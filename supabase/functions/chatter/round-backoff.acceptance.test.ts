import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runChatter } from './core.ts';
import { chatterPrompt, type ChatterInput } from '../../../engine/system/chatter.ts';
import { seededRng } from '../../../engine/system/pool.ts';
import { DatabaseError } from '../_shared/rpc.ts';
import { instance as dividedWorld } from '../../../instances/divided-world/index.ts';

// The staff loop, Task 3 (docs/plans/2026-12-21-staff-loop-plan.md): the day's first round asks `pool_chains` once for the posts its candidates quote, backs the candidates off, and keeps what is left.
// A round is run through `runChatter` with a fake database, as the existing round tests run one; the instance is Divided World's, whose roster has fangame, ontopic and quality-control.
//
// Not decided by the Spec, so not asserted: the name of the outcome's field that lists what was backed off (the cases look for an array of { staff, thread, outcome } among the outcome's own fields);
// the depth that entry carries; what the outcome says for a day whose round is not the first; whether `reaimed` is written on a kept pick that was not re-aimed (a kept pick is read with `reaimed ?? false`);
// the order of the ids in `pool_chains`'s call.

const SLOT = '2026-11-04T17:37:00.000Z';
const DAY = '2026-11-04';
const FANGAME = 'fangame';
const ONTOPIC = 'ontopic';
const QC = 'quality-control';
const GENERAL = '11111111-1111-4111-8111-111111111111';
const T1 = '33333333-3333-4333-8333-333333333331';
const T2 = '33333333-3333-4333-8333-333333333332';
const A1 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1';
const A2 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2';
const R = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1';
const LEAST = 0.000001;

const REAIMED = 'Why you are posting: someone spoke up in a thread the staff have been talking in, and nobody has answered them; you are replying to their post. Answer what they said. The staff\'s own back-and-forth above is not the subject.';

type Runner = Parameters<typeof runChatter>;
type Named = { staff: string; act: string | null; thread: string | null };
type ChainRow = { act: string; thread: string; depth: number; authors: string[]; reaim: string | null };

interface World {
  /** `pool.backoff.keep`. */
  keep?: number;
  /** The `named` signals the day's candidates come from. */
  named?: Named[];
  /** What `pool_chains` answers for each act it is asked about (acts with no row get none). */
  chains?: ChainRow[];
  /** `pool_chains` fails with a database error. */
  chainsFail?: boolean;
  /** The day's first round has passed, with these picks already kept. */
  kept?: { staff: string; pick: Record<string, unknown> }[];
}

function fakeDb(w: World = {}) {
  const calls: { fn: string; args: Record<string, any> }[] = [];
  const state = {
    days: new Set<string>(w.kept ? [DAY] : []),
    kept: (w.kept ?? []).map((k) => ({ day: DAY, ...k })) as { day: string; staff: string; pick: any }[],
    spends: [] as { day: string; staff: string; trigger: string; post_act: string }[],
    acts: [] as { id: string; staff: string; thread: string; target: string | null; body: string }[],
    n: 0,
  };
  const she = { subject: 'she', object: 'her', determiner: 'her', possessive: 'hers', reflexive: 'herself', plural: false };
  const db: Runner[0] = {
    async rpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
      calls.push({ fn, args });
      switch (fn) {
        case 'instance_settings':
          return { economy: dividedWorld.settings.economy, systemEnabled: true,
            pool: { ...dividedWorld.settings.pool, threadsWeekly: 0, backoff: { keep: w.keep ?? 0.5 }, sessions: { ...dividedWorld.settings.pool.sessions, perDay: 0 } } } as T;
        case 'claim_pool_round': return 'round-0001' as T;
        case 'claim_pool_run': return 'run-0001' as T;
        case 'pool_day_started': return state.days.has(String(args.on_day)) as T;
        case 'write_sessions': if (args.mark !== false) state.days.add(String(args.on_day)); return 0 as T;
        case 'sessions_day': return [] as T;
        case 'sessions_awake': return [] as T;
        case 'pool_context':
          return { season: { startsAt: Date.parse('2026-10-01T00:00:00Z'), endsAt: Date.parse('2026-12-30T00:00:00Z') }, boss: null, predecessor: null,
            offices: { [FANGAME]: 'member', [ONTOPIC]: 'member', [QC]: 'member' }, characters: {}, boards: { [GENERAL]: 'general' } } as T;
        case 'pool_orphans': return [] as T;
        case 'pool_week': return { spent: 0, threads: 0, today: state.spends.filter((s) => s.day === args.today).map((s) => ({ staff: s.staff, post_act: s.post_act, card_act: null, started_thread: false })) } as T;
        case 'pool_signals':
          return { named: (w.named ?? []).map((s) => ({ staff: s.staff, act: s.act, thread: s.thread, n: 1 })), quoted: [], legacy: [], reversals: [], handovers: [], hot: [], tallies: [] } as T;
        case 'pool_chains': {
          if (w.chainsFail) throw new DatabaseError('pool_chains: the connection dropped', '08006', 500);
          const asked = args.acts as string[];
          return (w.chains ?? []).filter((c) => asked.includes(c.act)).map((c) => ({ ...c })) as T;
        }
        case 'on_system_board': return [] as T;
        case 'keep_pick':
          if (!state.kept.some((k) => k.day === args.on_day && k.staff === args.of_staff)) state.kept.push({ day: String(args.on_day), staff: String(args.of_staff), pick: args.pick });
          return null as T;
        case 'kept_picks': return state.kept.filter((k) => k.day === args.on_day && !state.spends.some((s) => s.day === k.day && s.staff === k.staff)).map((k) => ({ staff: k.staff, pick: k.pick })) as T;
        case 'pool_waiting': return [] as T;
        case 'pool_chars_today': return 0 as T;
        case 'pool_read': {
          const named = (args.named as string[] | undefined) ?? [];
          const staff = String(args.staff_key);
          const posts = [{ act: `${args.in_thread}-open`, seq: 1, at: '2026-11-04T09:00:00.000Z', author: 'ann', name: 'Ann', pronouns: she, body: 'Hello there.', replyTo: null, quotes: [] as string[] },
            ...named.map((act, i) => ({ act, seq: i + 2, at: '2026-11-04T10:00:00.000Z', author: `poster-${i}`, name: `Poster${i}`, pronouns: null, body: `Post ${act} says hello.`, replyTo: null, quotes: [] as string[] }))];
          return { title: 'A thread', self: `self-${staff}`, posts } as T;
        }
        case 'pool_record': return { moves: [], rules: [], order: null } as T;
        case 'staff_points_latest': return null as T;
        case 'staff_memory_latest': return null as T;
        case 'staff_diary': return [] as T;
        case 'staff_loose_ends': return [] as T;
        case 'staff_day_last': return null as T;
        case 'staff_career': return { led: [], offices: [] } as T;
        case 'staff_notes_recent': return ['An earlier thought.'] as T;
        case 'character_faces': return {} as T;
        case 'post_effects_up': return 0 as T;
        case 'write_staff_act': {
          const a = { id: `act-${++state.n}`, staff: String(args.staff_key), thread: String(args.thread), target: (args.target as string | null) ?? null, body: String((args.payload as any).body) };
          state.acts.push(a);
          return { id: a.id } as T;
        }
        case 'write_staff_note': return 1 as T;
        case 'record_pool_spend':
          state.spends.push({ day: String(args.on_day), staff: String(args.of_staff), trigger: String(args.by_trigger), post_act: String(args.post) });
          return { status: 'spent' } as T;
        case 'open_pitches': return [] as T;
        default: throw new Error(`the fake database has no ${fn}`);
      }
    },
  };
  return { db, calls, state, of: (fn: string) => calls.filter((c) => c.fn === fn).map((c) => c.args), count: (fn: string) => calls.filter((c) => c.fn === fn).length, order: (fn: string) => calls.findIndex((c) => c.fn === fn) };
}

type Chat = { duty: string; tier: string; staff: string; system: string; messages: { role: string; content: string }[] };
function fakeModels() {
  const chats: Chat[] = [];
  const models: Runner[1] = {
    async chat(r: any) {
      chats.push(r);
      return { value: { words: `A reply from ${r.staff}.` }, usage: {}, provider: 'fake', model: 'fake', trims: [], retries: 0, costMicrodollars: 0 } as any;
    },
    async complete() { throw new Error('a pool post is never written on the old voice here'); },
  };
  return { models, chats };
}

const run = async (d: ReturnType<typeof fakeDb>, m: ReturnType<typeof fakeModels>) => {
  const out = await runChatter(d.db, m.models, dividedWorld, SLOT);
  assert.equal(out.status, 'ok');
  return out as Extract<typeof out, { status: 'ok' }>;
};
const chainOf = (act: string, thread: string, depth: number, reaim: string | null = null, authors = [FANGAME, ONTOPIC]): ChainRow => ({ act, thread, depth, authors: authors.slice(0, Math.max(depth, 1)), reaim });
/** What the outcome lists as backed off: every entry of an array among its fields that has a staff, a thread and an outcome of reaimed or dropped. */
const backedOffIn = (out: object) => Object.values(out).flatMap((v) => (Array.isArray(v) ? v : [])).filter((e): e is { staff: string; thread: string; outcome: string } =>
  typeof e === 'object' && e !== null && 'staff' in e && 'thread' in e && (e as { outcome?: unknown }).outcome !== undefined && ['reaimed', 'dropped'].includes(String((e as { outcome: unknown }).outcome)));
/** The kept pick of a persona. */
const keptOf = (d: ReturnType<typeof fakeDb>, staff: string) => d.of('keep_pick').filter((a) => a.of_staff === staff).map((a) => a.pick as Record<string, any>);

/** The back-off keeps a candidate when its draw is below keep to the power of the depth; these cases need ontopic's draw in T1 on this day above LEAST squared, which the Spec's seed fixes. */
const drawIsAbove = () => assert.ok(seededRng(`kayfabb-backoff:${DAY}:${ONTOPIC}:${T1}`)() >= LEAST ** 2, 'the draw for ontopic in T1 on this day is below keep squared; pick another thread for these cases');

// A named signal for ontopic on A1 in T1, whose chain is depth 3, with every posting persona among its authors (so Task 4's pull draws no one in): the setting the cases below read.
const deep = (reaim: string | null): World => ({ keep: LEAST, named: [{ staff: ONTOPIC, act: A1, thread: T1 }], chains: [chainOf(A1, T1, 3, reaim, [FANGAME, ONTOPIC, QC])] });

test('pool_chains is called once, with the distinct quoting ids of the day\'s candidates, before any pick is kept; with no candidate that quotes a post it is not called', async () => {
  const chains = [chainOf(A1, T1, 0), chainOf(A2, T2, 0)];
  const d = fakeDb({ named: [{ staff: FANGAME, act: A1, thread: T1 }, { staff: ONTOPIC, act: A1, thread: T1 }, { staff: QC, act: A2, thread: T2 }], chains });
  const out = await run(d, fakeModels());
  assert.equal(d.count('pool_chains'), 1, 'one call');
  const asked = d.of('pool_chains')[0]!.acts as string[];
  assert.deepEqual([...asked].sort(), [A1, A2], 'each distinct post once');
  assert.ok(d.order('pool_chains') >= 0 && d.order('pool_chains') < d.order('keep_pick'), 'before the first pick is kept');
  assert.deepEqual([...out.kept].sort(), [FANGAME, ONTOPIC, QC].sort(), 'depth 0 backs nothing off');

  const none = fakeDb({ named: [{ staff: ONTOPIC, act: null, thread: null }] });
  await run(none, fakeModels());
  assert.equal(none.count('pool_chains'), 0, 'no candidate quotes a post, so nothing is asked');
  assert.equal(none.count('keep_pick'), 1, 'and the pick is kept as ever');
});

test('[holds] with keep 1 the picks kept are the picks of today', async () => {
  const d = fakeDb({ ...deep(null), keep: 1 });
  const out = await run(d, fakeModels());
  assert.deepEqual(out.kept, [ONTOPIC]);
  const picks = keptOf(d, ONTOPIC);
  assert.equal(picks.length, 1);
  assert.equal(picks[0]!.trigger, 'named');
  assert.equal(picks[0]!.thread, T1);
  assert.equal(picks[0]!.quoting, A1);
  assert.equal(picks[0]!.act, A1);
  assert.equal(picks[0]!.subject ?? null, null);
  assert.equal(picks[0]!.reaimed ?? false, false);
});

test('keep at its least and a named signal on a post of depth 3 with no re-aim: that persona keeps no pick, and the outcome names the persona and thread as dropped', async () => {
  drawIsAbove();
  const d = fakeDb(deep(null));
  const m = fakeModels();
  const out = await run(d, m);
  assert.equal(d.count('pool_chains'), 1);
  assert.deepEqual(keptOf(d, ONTOPIC), [], 'no pick kept in that thread');
  assert.deepEqual(out.kept, []);
  assert.equal(d.count('write_staff_act'), 0, 'nothing is written');
  assert.equal(m.chats.length, 0, 'and no model is asked');
  const mine = backedOffIn(out).filter((b) => b.staff === ONTOPIC && b.thread === T1);
  assert.equal(mine.length, 1, `the outcome lists the persona and thread once: ${JSON.stringify(out)}`);
  assert.equal(mine[0]!.outcome, 'dropped');
});

test('the same with a re-aim: the kept pick quotes the re-aim and says reaimed, and when it is written its prompt holds the re-aim\'s reason and its write quotes the re-aim', async () => {
  drawIsAbove();
  const d = fakeDb(deep(R));
  const m = fakeModels();
  const out = await run(d, m);
  assert.deepEqual(out.kept, [ONTOPIC]);
  const picks = keptOf(d, ONTOPIC);
  assert.equal(picks.length, 1);
  assert.equal(picks[0]!.quoting, R, 'the pick quotes the re-aim');
  assert.equal(picks[0]!.act, R);
  assert.equal(picks[0]!.thread, T1);
  assert.equal(picks[0]!.subject ?? null, null);
  assert.equal(picks[0]!.reaimed, true);
  assert.equal(picks[0]!.trigger, 'named', 'its trigger is kept');

  assert.equal(m.chats.length, 1);
  assert.ok(m.chats[0]!.system.includes(REAIMED), 'the prompt holds the re-aim\'s reason');
  assert.ok(!m.chats[0]!.system.includes('Why you are posting: a post named you'), 'in place of the trigger\'s');
  const wrote = d.of('write_staff_act');
  assert.equal(wrote.length, 1);
  assert.equal(wrote[0]!.target, R, 'the write quotes the re-aim');
  assert.equal(wrote[0]!.thread, T1);
  const mine = backedOffIn(out).filter((b) => b.staff === ONTOPIC && b.thread === T1);
  assert.equal(mine.length, 1);
  assert.equal(mine[0]!.outcome, 'reaimed');
  assert.deepEqual(d.state.spends.map((s) => [s.staff, s.trigger]), [[ONTOPIC, 'named']], 'and the spend is the persona\'s, by its own trigger');
});

test('[holds] a kept pick stored before this, with no reaimed key, is written as today', async () => {
  const stored = { staff: ONTOPIC, pick: { staff: ONTOPIC, office: 'member', trigger: 'named', thread: T1, quoting: A1, act: A1, subject: null, startThread: false, cardSlot: false, mustSpin: false } };
  const d = fakeDb({ kept: [stored] });
  const m = fakeModels();
  const out = await run(d, m);
  assert.equal(m.chats.length, 1);
  assert.ok(m.chats[0]!.system.includes('Why you are posting: a post named you.'), 'the trigger\'s own reason');
  assert.ok(!m.chats[0]!.system.includes('someone spoke up'), 'and not the re-aim\'s');
  assert.deepEqual(d.of('write_staff_act').map((a) => [a.target, a.thread]), [[A1, T1]]);
  assert.deepEqual(out.picks.map((p) => p.status), ['posted']);
});

test('an error from pool_chains is thrown as the round\'s other reads are, and no pick is kept on that run', async () => {
  const d = fakeDb({ ...deep(R), chainsFail: true });
  await assert.rejects(run(d, fakeModels()), (e) => e instanceof DatabaseError && /pool_chains/.test(e.message));
  assert.equal(d.count('keep_pick'), 0);
  assert.deepEqual(d.state.kept, []);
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
  trigger: 'named',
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
} as unknown as ChatterInput;
const prompted = (o: Record<string, unknown>) => chatterPrompt({ ...promptBase, ...o } as unknown as ChatterInput).system;

test('chatterPrompt with reaimed true says why the persona is posting in place of the trigger\'s reason', () => {
  const system = prompted({ reaimed: true });
  assert.ok(system.includes(REAIMED), system);
  assert.ok(!system.includes('a post named you'), 'the trigger\'s reason is not there');
  for (const trigger of ['quoted', 'legacy', 'oldFlame', 'homeTurf', 'hotOnBeat']) {
    const s = prompted({ reaimed: true, trigger, subject: trigger === 'oldFlame' ? 'char-flame' : null });
    assert.ok(s.includes(REAIMED), `${trigger}: ${s}`);
    assert.ok(!s.includes('Why you are posting: a post replied to'), `${trigger}: the trigger's reason is not there`);
    assert.ok(!s.includes('strong feelings'), `${trigger}: the flame's reason is not there`);
  }
});

test('[holds] chatterPrompt without reaimed, or with it false, gives the trigger\'s own reason', () => {
  for (const o of [{}, { reaimed: false }, { reaimed: undefined }]) {
    const system = prompted(o);
    assert.ok(system.includes('Why you are posting: a post named you.'), JSON.stringify(o));
    assert.ok(!system.includes('someone spoke up'), JSON.stringify(o));
  }
  assert.ok(prompted({ trigger: 'quoted' }).includes('Why you are posting: a post replied to or quoted one of yours.'));
});
