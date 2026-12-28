import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RECAP_BUDGET_MS, runRecaps, windowStart, type RecapArgs, type RecapRun } from './recaps.ts';
import { DatabaseError, type Db } from '../_shared/rpc.ts';
import { instance as realInstance } from '../_shared/instance.ts';
import { placeholderWorld } from '../../../instances/divided-world/system/fixtures/index.ts';
import { AnswerRejected, LedgerWriteFailed, NotSent, PromptTooLong, SchemaRefused } from '../_shared/models/index.ts';
import { TransportFailure } from '../_shared/models/transport.ts';
import { phaseAt } from '../../../engine/system/phases.ts';
import { assertNeverAmplify, realStaff } from '../_shared/test-never-amplify.ts';
import type { ChatRequest, ModelResult, Models } from '../../../engine/system/model.ts';
import type { Instance } from '../../../engine/rules/types.ts';
import type { DayRecord } from '../../../engine/system/recap.ts';
import type { Memory } from '../../../engine/system/memory.ts';

const world: Instance = placeholderWorld(realInstance);
const H = 3_600_000;
const DAY = 24 * H;
const SLOT_AT = Date.parse('2026-11-01T09:23:00.000Z');
const SLOT = new Date(SLOT_AT).toISOString();
const SEASON = { startsAt: SLOT_AT - 30 * DAY, endsAt: SLOT_AT + 60 * DAY };
const BOSS = world.system.firstBoss;
const [MOD] = world.system.firstStaff;
const MEMBER = world.system.roster.find((p) => p.key !== BOSS && p.key !== MOD)!.key;
const ACT = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1';
const OTHER_ACT = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2';
const ANN = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1';
const BOB = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2';
const COUNTS = { excitedPositive: 0, excitedNegative: 0, calmPositive: 0, boredNegative: 0 };

/** A day's record for a persona that wrote one post; `wrote: 0` and no reactions is a quiet one. */
const busy = (over: Partial<DayRecord> = {}): DayRecord => ({
  acts: [{ act: ACT, kind: 'post', thread: 't1', title: 'Pineapple', seq: 3, at: '2026-10-31T20:00:00.000Z', text: 'Pineapple belongs on pizza.', reactions: {}, plays: [], answers: [] }],
  threads: [{ thread: 't1', title: 'Pineapple', board: 'Food', posts: 4, shown: [{ act: OTHER_ACT, character: ANN, name: 'Ann', seq: 4, at: '2026-10-31T21:00:00.000Z', text: 'No.', plays: [], reactions: {} }] }],
  crowd: { counts: { ...COUNTS, excitedPositive: 2 }, top: [] }, wrote: 1, notes: 0, answered: 1, ...over,
});
const still = (): DayRecord => ({ acts: [], threads: [], crowd: { counts: COUNTS, top: [] }, wrote: 0, notes: 0, answered: 0 });
const written = (over: Record<string, unknown> = {}) => ({
  entry: { items: [{ act: ACT, line: 'I said it and I meant it.' }], feeling: 'Smug.' }, loose: [], stance: 'shrug', reason: 'The crowd is the crowd.',
  profile: { interests: ['pizza'], favorites: [], mood: 'smug', signature: 'Mama mia' }, ...over,
});

interface World {
  offices?: Record<string, string>;
  records?: Record<string, DayRecord>;
  /** The rows already written (a resumed run, a failed day): by persona, with the meeting's slot. */
  rows?: { staff: string; meeting: number; slot: string; until: string; at: string; outcome: 'written' | 'quiet' | 'failed' }[];
  memories?: Record<string, Memory>;
  loose?: Record<string, unknown[]>;
  notes?: string[];
  site?: { posts: number; medianDay: number };
  /** What boss_dealings answers, by persona (default: nothing was done and no word stands). */
  dealings?: Record<string, unknown>;
  failOn?: string[];
  publicIds?: string[];
}

function fakeDb(w: World = {}) {
  const calls: { fn: string; args: Record<string, any> }[] = [];
  const rows = [...(w.rows ?? [])];
  const applied: Record<string, any>[] = [];
  const db: Db = {
    async rpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
      calls.push({ fn, args });
      if (w.failOn?.includes(fn)) throw new DatabaseError(`${fn}: the connection dropped`, '08006', 500);
      switch (fn) {
        case 'staff_day_done': return rows.some((r) => r.staff === args.of_staff && r.meeting === args.meeting) as T;
        // As the SQL answers: the newest row that is not failed.
        case 'staff_day_last': {
          const r = rows.filter((x) => x.staff === args.of_staff && x.outcome !== 'failed').sort((a, b) => b.slot.localeCompare(a.slot))[0];
          return (r ? { until: r.until, at: r.at } : null) as T;
        }
        case 'staff_day_record': return (w.records?.[String(args.of_staff)] ?? still()) as T;
        case 'boss_dealings': return (w.dealings?.[String(args.of_staff)] ?? null) as T;
        case 'site_activity': return (w.site ?? { posts: 10, medianDay: 10 }) as T;
        case 'staff_days_recent': return [] as T;
        case 'staff_memory_latest': return (w.memories?.[String(args.staff)] ?? null) as T;
        case 'staff_diary': return [] as T;
        case 'staff_loose_ends': return (w.loose?.[String(args.of_staff)] ?? []) as T;
        case 'staff_notes_recent': return (w.notes ?? []) as T;
        case 'staff_career': return { led: [], offices: [] } as T;
        case 'character_faces': return Object.fromEntries((args.ids as string[]).map((id) => [id, { name: id === ANN ? 'Ann' : 'Bob', pronouns: null }])) as T;
        case 'public_characters': return (args.ids as string[]).filter((id) => (w.publicIds ?? [ANN]).includes(id)) as T;
        case 'apply_recap': {
          const day = args.day as Record<string, any>;
          if (rows.some((r) => r.staff === args.of_staff && r.meeting === args.meeting)) return false as T;
          rows.push({ staff: String(args.of_staff), meeting: Number(args.meeting), slot: SLOT, until: day.until, at: new Date(SLOT_AT).toISOString(), outcome: day.outcome });
          applied.push(args);
          return true as T;
        }
        default: throw new Error(`the fake database has no ${fn}`);
      }
    },
  };
  return { db, calls, applied, rows, count: (fn: string) => calls.filter((c) => c.fn === fn).length };
}

function fakeModels(reply: (r: ChatRequest) => unknown) {
  const chats: ChatRequest[] = [];
  const models: Models = {
    async chat(r) {
      chats.push(r);
      const out = reply(r);
      if (out instanceof Error) throw out;
      return { value: out, usage: {}, provider: 'fake', model: 'fake', trims: [], retries: 0, costMicrodollars: 0 } as ModelResult<any>;
    },
    async complete() { throw new Error('a recap asks no completion'); },
  };
  return { models, chats };
}

const phase = phaseAt(SEASON, SLOT_AT, world.settings, world.system.roster.find((p) => p.key === BOSS));
const args = (over: Partial<RecapArgs> = {}): RecapArgs => ({ meeting: 7, slotAt: SLOT_AT, sinceAt: SLOT_AT - DAY, context: { season: SEASON, boss: BOSS }, offices: { [BOSS]: 'boss', [MOD!]: 'mod', [MEMBER]: 'member' }, phase, farewell: false, ...over });
const go = (d: ReturnType<typeof fakeDb>, m: ReturnType<typeof fakeModels>, over: Partial<RecapArgs> = {}, into: RecapRun[] = []) => runRecaps(d.db, m.models, world, args(over), into);

test('a quiet member makes no call and gets a quiet row, and a quiet day reads nothing more of the persona', async () => {
  const d = fakeDb({ offices: {} });
  const m = fakeModels(() => { throw new Error('no call'); });
  const out = await go(d, m, { offices: { [MEMBER]: 'member' } });
  assert.deepEqual(out, [{ staff: MEMBER, weight: 'quiet', outcome: 'quiet' }]);
  assert.equal(m.chats.length, 0);
  assert.equal(d.applied.length, 1);
  const a = d.applied[0]!;
  assert.equal(a.of_staff, MEMBER);
  assert.equal(a.meeting, 7);
  assert.deepEqual(a.day, { since: new Date(SLOT_AT - DAY).toISOString(), until: SLOT, counts: COUNTS, weight: 'quiet', outcome: 'quiet' });
  assert.equal(a.memory, null);
  assert.equal(a.profile, null);
  for (const fn of ['site_activity', 'staff_diary', 'staff_memory_latest', 'staff_notes_recent', 'staff_career', 'staff_loose_ends', 'staff_days_recent']) assert.equal(d.count(fn), 0, `${fn} is not read for a quiet day`);
});

test('an ordinary Mod\'s call is steady and a pivotal one\'s strong, each a recap call naming its own staff and the meeting', async () => {
  const records = { [MOD!]: busy(), [MEMBER]: busy() };
  const d = fakeDb({ records });
  const m = fakeModels(() => written());
  await go(d, m, { offices: { [MOD!]: 'mod' } });
  assert.equal(m.chats.length, 1);
  assert.equal(m.chats[0]!.duty, 'recap');
  assert.equal(m.chats[0]!.tier, 'steady');
  assert.equal(m.chats[0]!.staff, MOD);
  assert.equal(m.chats[0]!.meeting, 7);
  assert.ok(m.chats[0]!.schema && m.chats[0]!.rules && m.chats[0]!.maxTokens > 0);
  assert.ok(m.chats[0]!.system.includes('This is the end of your day') && m.chats[0]!.messages[0]!.content.includes(`[act ${ACT}]`));
  // The same day in the farewell window is pivotal: the strong tier.
  const e = fakeDb({ records });
  const n = fakeModels(() => written());
  const out = await go(e, n, { offices: { [MOD!]: 'mod', [MEMBER]: 'member' }, farewell: true });
  assert.deepEqual(n.chats.map((c) => [c.staff, c.tier, c.duty]), [[MOD, 'strong', 'recap'], [MEMBER, 'strong', 'recap']].sort((x, y) => world.system.roster.findIndex((p) => p.key === x[0]) - world.system.roster.findIndex((p) => p.key === y[0])));
  assert.ok(out.every((r) => r.weight === 'pivotal' && r.outcome === 'written'));
  assert.equal(e.applied[0]!.day.weight, 'pivotal');
});

test('a beat unlocked in the window makes the Boss\'s day pivotal, never a Mod\'s; the phase changing makes everyone\'s', async () => {
  const records = { [BOSS]: busy(), [MOD!]: busy() };
  const arc = { beats: [{ key: 'split', mini: false, due: false, unlockedAt: new Date(SLOT_AT - 2 * H).toISOString() }], heldBack: [] };
  const two = { [BOSS]: 'boss', [MOD!]: 'mod' };
  const d = fakeDb({ records });
  const m = fakeModels(() => written());
  const out = await go(d, m, { offices: two, context: { season: SEASON, boss: BOSS, arc } });
  assert.deepEqual(out.map((r) => [r.staff, r.weight]).sort(), [[BOSS, 'pivotal'], [MOD, 'ordinary']].sort());
  // An unlock before the window is not in it.
  const old = fakeDb({ records });
  const o = await go(old, fakeModels(() => written()), { offices: two, context: { season: SEASON, boss: BOSS, arc: { ...arc, beats: [{ ...arc.beats[0]!, unlockedAt: new Date(SLOT_AT - 3 * DAY).toISOString() }] } } });
  assert.deepEqual(o.map((r) => r.weight), ['ordinary', 'ordinary']);
  // The meeting's phase differs from the phase at the window's start.
  const shifted = { ...phase, phase: phase.phase === 'reign' ? 'meltdown' as const : 'reign' as const };
  const p = await go(fakeDb({ records }), fakeModels(() => written()), { offices: two, phase: shifted });
  assert.ok(p.every((r) => r.weight === 'pivotal'));
});

test('the season beginning in the window is pivotal, by its start alone', async () => {
  const season = { startsAt: SLOT_AT - 3 * H, endsAt: SLOT_AT + 60 * DAY };
  // Neutral: the site at its median, no phase change, no beat, no farewell and a crowd with no history to be bigger than.
  const only = { phase: phaseAt(season, SLOT_AT, world.settings, world.system.roster.find((p) => p.key === BOSS)) };
  const out = await go(fakeDb({ records: { [MOD!]: busy() } }), fakeModels(() => written()), { ...only, context: { season, boss: BOSS }, offices: { [MOD!]: 'mod' }, sinceAt: season.startsAt });
  assert.deepEqual(out.map((r) => r.weight), ['pivotal']);
  const earlier = await go(fakeDb({ records: { [MOD!]: busy() } }), fakeModels(() => written()), { offices: { [MOD!]: 'mod' } });
  assert.deepEqual(earlier.map((r) => r.weight), ['ordinary'], 'a season that began long before the window is no reason');
});

test('every character the record names, and not only the memory, is looked up for its face', async () => {
  const record = busy({ acts: [{ ...busy().acts[0]!, answers: [{ act: 'cccccccc-cccc-4ccc-8ccc-ccccccccccc1', character: BOB, name: 'Bob', at: '2026-10-31T22:00:00.000Z', text: 'Nope.', quotes: false }] }] });
  const d = fakeDb({ records: { [MOD!]: record } });
  await go(d, fakeModels(() => written()), { offices: { [MOD!]: 'mod' } });
  assert.deepEqual((d.calls.find((c) => c.fn === 'character_faces')!.args.ids as string[]).sort(), [ANN, BOB], 'the answer\'s and the shown post\'s characters, with no memory at all');
});

test('the site is read once over the meeting\'s own window, and its posts are compared per day: three ordinary days are not pivotal', async () => {
  const d = fakeDb({ records: { [MOD!]: busy() }, site: { posts: 30, medianDay: 10 } });
  const out = await go(d, fakeModels(() => written()), { offices: { [MOD!]: 'mod' }, sinceAt: SLOT_AT - 3 * DAY });
  assert.equal(d.calls.find((c) => c.fn === 'site_activity')!.args.since, new Date(SLOT_AT - 3 * DAY).toISOString());
  assert.deepEqual(out.map((r) => r.weight), ['ordinary']);
  const busier = fakeDb({ records: { [MOD!]: busy() }, site: { posts: 60, medianDay: 10 } });
  assert.deepEqual((await go(busier, fakeModels(() => written()), { offices: { [MOD!]: 'mod' }, sinceAt: SLOT_AT - 3 * DAY })).map((r) => r.weight), ['pivotal'], 'twenty a day against a median of ten is');
});

test('the Boss gets a recap like any persona, and a Boss with no memory reads the memory its persona inherits', async () => {
  const bossPersona = world.system.roster.find((p) => p.key === BOSS)!;
  const inherited = { hobby: { name: 'chess', since: '2026-10-01', from: 'Ann' }, opinions: [], grudges: [], realWorld: [], marks: [] } as Memory;
  const tuned: Instance = { ...world, system: { ...world.system, roster: world.system.roster.map((p) => (p.key === BOSS ? { ...bossPersona, inheritsMemoryOf: MEMBER } : p)) } };
  const d = fakeDb({ records: { [BOSS]: busy() }, memories: { [MEMBER]: inherited } });
  const m = fakeModels(() => written());
  const out = await runRecaps(d.db, m.models, tuned, args({ offices: { [BOSS]: 'boss' } }), []);
  assert.deepEqual(out.map((r) => [r.staff, r.outcome]), [[BOSS, 'written']]);
  assert.equal(m.chats[0]!.staff, BOSS);
  assert.deepEqual(d.calls.filter((c) => c.fn === 'staff_memory_latest').map((c) => c.args.staff), [BOSS, MEMBER]);
  assert.ok(m.chats[0]!.messages[0]!.content.includes('chess'), 'the inherited memory is in the prompt');
});

test('a written day is applied with its entry, loose ends, stance, reason and profile, and no memory where the answer changed none', async () => {
  const d = fakeDb({ records: { [MOD!]: busy() }, loose: { [MOD!]: [{ act: ACT, line: 'Ann never answered.', raisedAt: '2026-10-30T00:00:00Z', carried: 1, newest: null, lastDay: false }] } });
  const m = fakeModels(() => written({ loose: [{ act: ACT, line: 'Still waiting on Ann.' }], about: ACT }));
  await go(d, m, { offices: { [MOD!]: 'mod' } });
  const a = d.applied[0]!;
  assert.equal(a.day.outcome, 'written');
  assert.deepEqual(a.day.entry, { items: [{ act: ACT, line: 'I said it and I meant it.' }], feeling: 'Smug.' });
  assert.deepEqual(a.day.loose, [{ act: ACT, line: 'Still waiting on Ann.' }]);
  assert.equal(a.day.stance, 'shrug');
  assert.equal(a.day.about, ACT);
  assert.equal(a.day.reason, 'The crowd is the crowd.');
  assert.equal(a.memory, null, 'no change, no new memory');
  assert.deepEqual(a.profile, { interests: ['pizza'], favorites: [], mood: 'smug', signature: 'Mama mia' });
});

test('every character the changes name is checked against public_characters: a masked one is left out of the new memory', async () => {
  const d = fakeDb({ records: { [MOD!]: busy() }, publicIds: [ANN] });
  const changes = { opinions: [{ character: ANN, score: 3, note: 'Fair.', act: OTHER_ACT }, { character: BOB, score: -2, note: 'Rude.', act: OTHER_ACT }] };
  const m = fakeModels(() => written({ changes }));
  await go(d, m, { offices: { [MOD!]: 'mod' } });
  assert.deepEqual(d.calls.find((c) => c.fn === 'public_characters')!.args.ids.sort(), [ANN, BOB]);
  const memory = d.applied[0]!.memory as Memory;
  assert.deepEqual(memory.opinions.map((o) => o.character), [ANN]);
});

test('an about that is not the persona\'s own Act is dropped before apply_recap (which would refuse it), the entry standing', async () => {
  const d = fakeDb({ records: { [MOD!]: busy() } });
  const m = fakeModels(() => written({ about: OTHER_ACT }));
  const out = await go(d, m, { offices: { [MOD!]: 'mod' } });
  assert.equal(d.applied[0]!.day.about, null);
  assert.equal(d.applied[0]!.day.outcome, 'written');
  assert.deepEqual(out[0]!.trims, [{ path: 'about', predicate: 'ownAct', before: 1, after: 0 }]);
});

test('a rejected answer writes a failed row, the next persona\'s recap still runs, and the run goes on', async () => {
  const d = fakeDb({ records: { [MOD!]: busy(), [MEMBER]: busy() } });
  const m = fakeModels((r) => (r.staff === MOD ? new AnswerRejected('the answer was not usable', 'shape') : written()));
  const into: RecapRun[] = [];
  const out = await go(d, m, { offices: { [MOD!]: 'mod', [MEMBER]: 'member' } }, into);
  assert.equal(out, into, 'the outcomes are pushed onto the array it is given');
  const by = Object.fromEntries(out.map((r) => [r.staff, r]));
  assert.deepEqual(by[MOD!], { staff: MOD, weight: 'ordinary', outcome: 'failed', predicate: 'shape' });
  assert.equal(by[MEMBER]!.outcome, 'written');
  assert.equal(m.chats.length, 2);
  const failed = d.applied.find((a) => a.of_staff === MOD)!;
  assert.equal(failed.day.outcome, 'failed');
  assert.equal(failed.day.weight, 'ordinary');
  assert.deepEqual(failed.day.counts, { ...COUNTS, excitedPositive: 2 });
  assert.equal(failed.memory, null);
  assert.equal(failed.profile, null);
  assert.ok(!('entry' in failed.day) && !('stance' in failed.day));
});

test('a refused schema, a prompt too long, a transport failure and a repair that rejects each write a failed row with the predicate', async () => {
  const cases: [string, unknown, string][] = [
    ['schema', new SchemaRefused([{ path: '', predicate: 'keyword(minLength)' }]), 'keyword(minLength)'],
    ['too long', new PromptTooLong(900_000, 100_000), 'promptTooLong'],
    ['transport', new TransportFailure('upstream 529', 529), 'transport'],
    ['no stance', { entry: { items: [{ act: ACT, line: 'x' }], feeling: 'y' }, reason: 'because' }, 'required'],
  ];
  for (const [name, reply, predicate] of cases) {
    const d = fakeDb({ records: { [MOD!]: busy() } });
    const out = await go(d, fakeModels(() => reply), { offices: { [MOD!]: 'mod' } });
    assert.equal(out[0]!.outcome, 'failed', name);
    assert.ok(out[0]!.predicate === predicate || (name === 'no stance' && typeof out[0]!.predicate === 'string'), `${name}: ${out[0]!.predicate}`);
    assert.equal(d.applied[0]!.day.outcome, 'failed', name);
  }
});

test('a database error in a recap fails the run, as does an unrecorded model call', async () => {
  for (const fn of ['staff_day_record', 'staff_diary', 'apply_recap']) {
    const d = fakeDb({ records: { [MOD!]: busy() }, failOn: [fn] });
    await assert.rejects(go(d, fakeModels(() => written()), { offices: { [MOD!]: 'mod' } }), (e: unknown) => e instanceof DatabaseError, fn);
  }
  const d = fakeDb({ records: { [MOD!]: busy(), [MEMBER]: busy() } });
  await assert.rejects(go(d, fakeModels(() => new LedgerWriteFailed('ledger down')), { offices: { [MOD!]: 'mod', [MEMBER]: 'member' } }), (e: unknown) => e instanceof LedgerWriteFailed);
  assert.equal(d.applied.length, 0, 'no row is written for a persona whose call died of the ledger, and the run stops');
});

test('a run that dies keeps the recaps it made on the array it was given', async () => {
  const d = fakeDb({ records: { [MOD!]: busy(), [MEMBER]: busy() } });
  const into: RecapRun[] = [];
  await assert.rejects(go(d, fakeModels((r) => (r.staff === MOD ? new LedgerWriteFailed('down') : written())), { offices: { [MOD!]: 'mod', [MEMBER]: 'member' } }, into));
  assert.deepEqual(into.map((r) => r.staff), [MEMBER], 'the persona before the failing one is on the record');
});

test('a second run of the same meeting makes no second recap call: a persona with a row is skipped before any read', async () => {
  const d = fakeDb({ records: { [MOD!]: busy(), [MEMBER]: busy() } });
  const m = fakeModels(() => written());
  const offices = { [MOD!]: 'mod', [MEMBER]: 'member' };
  await go(d, m, { offices });
  assert.equal(m.chats.length, 2);
  const before = d.calls.length;
  const again = await go(d, m, { offices });
  assert.equal(m.chats.length, 2, 'no second call');
  assert.equal(d.applied.length, 2, 'no second row');
  assert.deepEqual(again, []);
  assert.deepEqual(d.calls.slice(before).map((c) => c.fn), ['staff_day_last', 'staff_day_last', 'staff_day_done', 'staff_day_done'], 'only the row that orders the run and the check are read');
  // A persona whose row is missing (the run died between two) is the only one done on the resume.
  const e = fakeDb({ records: { [MOD!]: busy(), [MEMBER]: busy() }, rows: [{ staff: MOD!, meeting: 7, slot: SLOT, until: SLOT, at: SLOT, outcome: 'written' }] });
  const n = fakeModels(() => written());
  await go(e, n, { offices });
  assert.deepEqual(n.chats.map((c) => c.staff), [MEMBER]);
});

test('the window starts where the last written or quiet row ended; a persona whose last row is failed is read from the window before it', async () => {
  const until = (days: number) => new Date(SLOT_AT - days * DAY).toISOString();
  const row = (outcome: 'written' | 'quiet' | 'failed', days: number, meeting: number) => ({ staff: MOD!, meeting, slot: until(days), until: until(days), at: until(days), outcome });
  const sinceOf = async (rows: ReturnType<typeof row>[], over: Partial<RecapArgs> = {}) => {
    const d = fakeDb({ rows });
    await go(d, fakeModels(() => written()), { offices: { [MOD!]: 'mod' }, ...over });
    return d.calls.find((c) => c.fn === 'staff_day_record')!.args;
  };
  const written2 = await sinceOf([row('written', 2, 1)]);
  assert.equal(written2.since, until(2));
  assert.equal(written2.until, SLOT);
  assert.deepEqual(written2.caps, { threadsMost: 8, postsMost: 6, repliesMost: 8 });
  assert.equal((await sinceOf([row('quiet', 2, 1)])).since, until(2), 'a quiet row ends a window as a written one does');
  assert.equal((await sinceOf([row('written', 3, 1), row('failed', 1, 2)])).since, until(3), 'the failed day is read by the next window');
  assert.equal((await sinceOf([row('failed', 1, 2)])).since, new Date(SLOT_AT - DAY).toISOString(), 'with no other row, the meeting\'s own first window');
  assert.equal((await sinceOf([row('written', 20, 1)])).since, until(7), 'never more than CATCH_UP_DAYS back');
  assert.equal((await sinceOf([row('written', 20, 1)], { context: { season: { startsAt: SLOT_AT - 4 * DAY, endsAt: SLOT_AT + DAY }, boss: BOSS } })).since, new Date(SLOT_AT - 4 * DAY).toISOString(), 'nor before the season');
  assert.equal((await sinceOf([{ ...row('written', 0, 1), until: new Date(SLOT_AT - 1000).toISOString() }])).since, new Date(SLOT_AT - 60_000).toISOString(), 'a window ends after it starts');
});

test('a failed row is not where the next run\'s window starts, end to end through the fake\'s own staff_day_last', async () => {
  const d = fakeDb({ rows: [{ staff: MOD!, meeting: 3, slot: new Date(SLOT_AT - 3 * DAY).toISOString(), until: new Date(SLOT_AT - 3 * DAY).toISOString(), at: new Date(SLOT_AT - 3 * DAY).toISOString(), outcome: 'written' }], records: { [MOD!]: busy() } });
  await go(d, fakeModels(() => new AnswerRejected('no', 'shape')), { offices: { [MOD!]: 'mod' }, meeting: 8 });
  assert.equal(d.rows.at(-1)!.outcome, 'failed');
  d.rows.at(-1)!.slot = new Date(SLOT_AT).toISOString();
  const second = await go(d, fakeModels(() => written()), { offices: { [MOD!]: 'mod' }, meeting: 9, slotAt: SLOT_AT + DAY });
  assert.equal(second[0]!.outcome, 'written');
  const reads = d.calls.filter((c) => c.fn === 'staff_day_record');
  assert.equal(reads[1]!.args.since, new Date(SLOT_AT - 3 * DAY).toISOString());
});

test('the notes are read since the last row\'s time (none where it has no row), the site once for the run, and the persona\'s memory names are looked up', async () => {
  const memory = { hobby: { name: 'chess', since: '2026-10-01', from: 'Ann' }, opinions: [{ character: ANN, score: 2, note: 'Kind.', at: '2026-10-20' }], grudges: [], realWorld: [], marks: [] } as Memory;
  const at = new Date(SLOT_AT - 2 * DAY).toISOString();
  const d = fakeDb({ records: { [MOD!]: busy(), [MEMBER]: busy() }, memories: { [MOD!]: memory }, rows: [{ staff: MOD!, meeting: 1, slot: at, until: at, at, outcome: 'written' }], notes: ['I think Ann is up to something.'] });
  const m = fakeModels(() => written());
  await go(d, m, { offices: { [MOD!]: 'mod', [MEMBER]: 'member' } });
  const notes = d.calls.filter((c) => c.fn === 'staff_notes_recent');
  assert.deepEqual(notes.map((c) => [c.args.of_staff, c.args.since, c.args.most]), [[MOD, at, world.settings.pool.notesRead], [MEMBER, null, world.settings.pool.notesRead]].sort((x, y) => world.system.roster.findIndex((p) => p.key === x[0]) - world.system.roster.findIndex((p) => p.key === y[0])));
  assert.equal(d.count('site_activity'), 1, 'once for the run');
  assert.deepEqual(d.calls.find((c) => c.fn === 'character_faces')!.args.ids, [ANN]);
  const prompt = m.chats.find((c) => c.staff === MOD)!.messages[0]!.content;
  assert.ok(prompt.includes('Ann (') && prompt.includes(`[${ANN}]`), 'the opinion names Ann with her id');
  assert.ok(prompt.includes('I think Ann is up to something.'));
});

test('the roster\'s order, posting offices only: a benched or waiting persona and a key off the roster are not asked', async () => {
  const d = fakeDb({ records: { [BOSS]: busy(), [MOD!]: busy(), [MEMBER]: busy() } });
  const m = fakeModels(() => written());
  await go(d, m, { offices: { [MEMBER]: 'member', [BOSS]: 'boss', [MOD!]: 'benched', 'not-on-the-roster': 'member' } });
  const order = world.system.roster.map((p) => p.key).filter((k) => k === BOSS || k === MEMBER);
  assert.deepEqual(m.chats.map((c) => c.staff), order);
  assert.equal(d.count('staff_day_done'), 2);
});

test('windowStart: the last good slot, else a day back or the season; at most seven days, never before the season, a minute before the slot at the latest', () => {
  const s = { startsAt: SLOT_AT - 30 * DAY };
  assert.equal(windowStart(s, new Date(SLOT_AT - 2 * DAY).toISOString(), SLOT_AT), SLOT_AT - 2 * DAY);
  assert.equal(windowStart(s, null, SLOT_AT), SLOT_AT - DAY);
  assert.equal(windowStart({ startsAt: SLOT_AT - 3 * H }, null, SLOT_AT), SLOT_AT - 3 * H);
  assert.equal(windowStart(s, new Date(SLOT_AT - 20 * DAY).toISOString(), SLOT_AT), SLOT_AT - 7 * DAY);
  assert.equal(windowStart(s, new Date(SLOT_AT).toISOString(), SLOT_AT), SLOT_AT - 60_000);
});

test('the budget: a persona that would start after it is spent makes no call and no row, is named deferred, and the ones before it stand', async () => {
  const d = fakeDb({ records: { [BOSS]: busy(), [MOD!]: busy(), [MEMBER]: busy() } });
  const m = fakeModels(() => written());
  let t = 0;
  const into: RecapRun[] = [];
  // Each persona's turn reads the clock once, 400 ms apart: the first two start inside 1000 ms, the third at 1200.
  const out = await go(d, m, { offices: { [BOSS]: 'boss', [MOD!]: 'mod', [MEMBER]: 'member' }, startedAt: 0, budgetMs: 1_000, clock: () => (t += 400) }, into);
  const order = world.system.roster.map((p) => p.key).filter((k) => [BOSS, MOD, MEMBER].includes(k));
  assert.deepEqual(m.chats.map((c) => c.staff), order.slice(0, 2));
  assert.deepEqual(d.applied.map((a) => a.of_staff), order.slice(0, 2), 'the deferred one writes no row, so its next window widens');
  assert.deepEqual(out.map((r) => [r.staff, r.outcome]), [[order[0], 'written'], [order[1], 'written'], [order[2], 'deferred']]);
  assert.deepEqual(into, out, 'the run\'s record lists it');
  assert.ok(!d.calls.some((c) => c.args.of_staff === order[2] && c.fn !== 'staff_day_done' && c.fn !== 'staff_day_last'), 'nothing of the deferred persona is read but the row that orders the run');
});

const ROSTER3 = world.system.roster.map((p) => p.key).filter((k) => [BOSS, MOD, MEMBER].includes(k));
const ALL3 = { [BOSS]: 'boss', [MOD!]: 'mod', [MEMBER]: 'member' };
const row = (staff: string, at: number, meeting = 1) => ({ staff, meeting, slot: new Date(at).toISOString(), until: new Date(at).toISOString(), at: new Date(at).toISOString(), outcome: 'written' as const });

test('the persona whose recap is oldest goes first: one deferred on day 1 is recapped before the one that was not, on day 2', async () => {
  const d = fakeDb({ records: { [BOSS]: busy(), [MOD!]: busy(), [MEMBER]: busy() } });
  const m = fakeModels(() => written());
  // The clock spends the whole budget on the first call made; day 1 has room for one persona, day 2 for two.
  const day1 = await go(d, m, { offices: ALL3, startedAt: 0, budgetMs: 1_000, clock: () => (m.chats.length >= 1 ? 1_000 : 0) });
  assert.deepEqual(day1.map((r) => [r.staff, r.outcome]), [[ROSTER3[0], 'written'], [ROSTER3[1], 'deferred'], [ROSTER3[2], 'deferred']]);
  const before = m.chats.length;
  const day2 = await go(d, m, { meeting: 8, slotAt: SLOT_AT + DAY, sinceAt: SLOT_AT, offices: ALL3, startedAt: 0, budgetMs: 1_000, clock: () => (m.chats.length >= before + 2 ? 1_000 : 0) });
  assert.deepEqual(day2.map((r) => [r.staff, r.outcome]), [[ROSTER3[1], 'written'], [ROSTER3[2], 'written'], [ROSTER3[0], 'deferred']]);
});

test('a persona with no row goes before those with rows, the oldest row first, and roster order settles ties', async () => {
  const [a, b, c] = ROSTER3 as [string, string, string];
  const run = async (rows: ReturnType<typeof row>[]) => {
    const d = fakeDb({ rows, records: { [a]: busy(), [b]: busy(), [c]: busy() } });
    const m = fakeModels(() => written());
    await go(d, m, { offices: ALL3 });
    return m.chats.map((x) => x.staff);
  };
  assert.deepEqual(await run([row(a, SLOT_AT - 3 * H), row(b, SLOT_AT - 2 * H)]), [c, a, b], 'no row first, then the older row');
  assert.deepEqual(await run([row(a, SLOT_AT - H), row(c, SLOT_AT - 5 * H)]), [b, c, a]);
  assert.deepEqual(await run([row(a, SLOT_AT - 2 * H), row(b, SLOT_AT - 2 * H), row(c, SLOT_AT - 2 * H)]), [a, b, c], 'ties keep the roster order');
  assert.deepEqual(await run([row(b, SLOT_AT - 2 * H)]), [a, c, b], 'ties among those with no row keep the roster order');
});

test('a spent budget defers a persona that has no row yet, never one that already has it (it would have been skipped)', async () => {
  const d = fakeDb({ rows: [{ staff: MOD!, meeting: 7, slot: SLOT, until: SLOT, at: SLOT, outcome: 'written' }], records: { [MEMBER]: busy() } });
  const m = fakeModels(() => written());
  const out = await go(d, m, { offices: { [MOD!]: 'mod', [MEMBER]: 'member' }, startedAt: 0, budgetMs: 10, clock: () => 50 });
  assert.deepEqual(out, [{ staff: MEMBER, outcome: 'deferred' }]);
  assert.equal(m.chats.length, 0);
});

test('the default budget leaves the meeting its time inside the 150 seconds the cron waits', () => {
  assert.equal(RECAP_BUDGET_MS, 60_000);
});

test('a recap the model layer would not send is deferred, with no row, so the next day reads it (#2610)', async () => {
  const d = fakeDb({ records: { [MOD!]: busy() } });
  const out = await go(d, fakeModels(() => { throw new NotSent(); }), { offices: { [MOD!]: 'mod' } });
  assert.deepEqual(out, [{ staff: MOD, outcome: 'deferred' }]);
  assert.equal(d.applied.length, 0);
});

test('where apply_recap answers false, another run wrote this persona\'s row first: the record says done, not written', async () => {
  const d = fakeDb({ records: { [MOD!]: busy() } });
  const real = d.db.rpc.bind(d.db);
  (d.db as { rpc: Db['rpc'] }).rpc = async <T,>(fn: string, a: Record<string, unknown>) => (fn === 'apply_recap' ? (false as T) : real<T>(fn, a));
  const out = await go(d, fakeModels(() => written()), { offices: { [MOD!]: 'mod' } });
  assert.deepEqual(out.map((r) => [r.staff, r.outcome]), [[MOD, 'done']]);
});

test('a memory stored before the diary (a wheelhouse, opinions with no act or day) is read by the prompt, and the written memory drops the wheelhouse and keeps the opinions the day left alone', async () => {
  const old = { hobby: { name: 'knitting', since: '2026-01-01', from: 'Ann' }, opinions: [{ character: ANN, score: 2, note: 'Seems fine.' }, { character: BOB, score: -1, note: 'Grumpy.' }], grudges: [], wheelhouse: ['speedruns'], realWorld: [], marks: [] } as unknown as Memory;
  const d = fakeDb({ records: { [MOD!]: busy() }, memories: { [MOD!]: old }, publicIds: [ANN, BOB] });
  const m = fakeModels(() => written({ changes: { opinions: [{ character: ANN, score: 4, note: 'Fair.', act: OTHER_ACT }] } }));
  await go(d, m, { offices: { [MOD!]: 'mod' } });
  const prompt = m.chats[0]!.messages[0]!.content;
  assert.ok(prompt.includes('Seems fine.') && prompt.includes('Grumpy.'), 'the undated opinions are in the prompt');
  const memory = d.applied[0]!.memory as Memory;
  assert.equal('wheelhouse' in memory, false, 'the wheelhouse is dropped');
  const bob = memory.opinions.find((o) => o.character === BOB)!;
  assert.deepEqual(bob, { character: BOB, score: -1, note: 'Grumpy.' }, 'the opinion the day left alone stays as it was, undated');
  assert.equal(memory.opinions.find((o) => o.character === ANN)!.score, 4);
});


/* ----------------------------------------------------------- the Boss's word (the boss word plan, Task 4) ---- */

const WORD = { line: 'Watch the pie thread.', slot: '2026-10-30T09:00:00.000Z', meeting: 41 };
const dealings = (over: Record<string, unknown> = {}) => ({ word: WORD, beat: null, allowance: null, rulings: [], ...over });

test('boss_dealings is read for each persona over its own window and rides on the record; a word that stands is asked about and its answer is written with the word\'s meeting', async () => {
  const d = fakeDb({ records: { [MOD!]: busy() }, dealings: { [MOD!]: dealings() } });
  const m = fakeModels(() => written({ word: { answer: 'followed', reason: 'Watched it.' } }));
  const out = await go(d, m, { offices: { [MOD!]: 'mod' } });
  assert.equal(out[0]!.outcome, 'written');
  const asked = d.calls.find((c) => c.fn === 'boss_dealings')!;
  assert.deepEqual(asked.args, { of_staff: MOD, since: new Date(SLOT_AT - DAY).toISOString(), at: SLOT });
  assert.ok((m.chats[0]!.schema as any).properties.word, 'the schema asks for the word');
  assert.match(m.chats[0]!.messages[0]!.content, /followed, ignored or defied/);
  assert.deepEqual(d.applied[0]!.day.word, { meeting: 41, answer: 'followed', reason: 'Watched it.' });
});

test('no word standing: the schema does not ask, an answer is dropped, and the day carries no word', async () => {
  const d = fakeDb({ records: { [MOD!]: busy() }, dealings: { [MOD!]: dealings({ word: null }) } });
  const m = fakeModels(() => written({ word: { answer: 'defied', reason: 'x' } }));
  await go(d, m, { offices: { [MOD!]: 'mod' } });
  assert.ok(!(m.chats[0]!.schema as any).properties.word);
  assert.equal('word' in d.applied[0]!.day, false);
});

test('a word that stands and an answer that gave none writes the day with no word', async () => {
  const d = fakeDb({ records: { [MOD!]: busy() }, dealings: { [MOD!]: dealings() } });
  const m = fakeModels(() => written());
  const out = await go(d, m, { offices: { [MOD!]: 'mod' } });
  assert.equal(out[0]!.outcome, 'written');
  assert.equal('word' in d.applied[0]!.day, false);
  assert.ok(out[0]!.trims?.some((t) => t.path === 'word' && t.predicate === 'answered'), JSON.stringify(out[0]));
});

test('what the Boss did alone makes the day more than quiet: a persona that did nothing but lose a board is asked', async () => {
  const d = fakeDb({ dealings: { [MOD!]: dealings({ word: null, beat: { added: [], removed: [{ id: 'b1', name: 'Food' }] } }) } });
  const m = fakeModels(() => written());
  const out = await go(d, m, { offices: { [MOD!]: 'mod' } });
  assert.equal(out[0]!.weight === 'quiet', false, JSON.stringify(out));
  assert.equal(m.chats.length, 1);
  assert.match(m.chats[0]!.messages[0]!.content, /took Food off your beat/);
});

test('never-amplify, the recap: the persona asked is told the never-amplify list', async () => {
  const d = fakeDb({ records: { [MOD!]: busy() } });
  const m = fakeModels(() => written());
  await runRecaps(d.db, m.models, realStaff(), args({ offices: { [MOD!]: 'mod' } }), []);
  assertNeverAmplify(m.chats);
});
