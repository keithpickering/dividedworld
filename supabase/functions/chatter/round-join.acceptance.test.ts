import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runChatter } from './core.ts';
import { seededRng } from '../../../engine/system/pool.ts';
import { DatabaseError } from '../_shared/rpc.ts';
import { instance as dividedWorld } from '../../../instances/divided-world/index.ts';

// The staff loop, Task 4 (docs/plans/2026-12-21-staff-loop-plan.md): a deep chain in a thread pulls a core that has not been in it; the day's first round keeps that core's `chain` pick.
// A round is run through `runChatter` with a fake database, as the existing round tests run one; the instance is Divided World's, whose roster has fangame, ontopic and quality-control.
//
// Not decided by the Spec, so not asserted: the order of the day's candidates; the model's prompt beyond the reason's sentence.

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

const drawIsAbove = () => assert.ok(seededRng(`kayfabb-backoff:${DAY}:${ONTOPIC}:${T1}`)() >= LEAST ** 2, 'pick another thread for these cases');
const CHAIN_REASON = 'Why you are posting: the staff have been going back and forth in this thread for a while, and you have not been part of it.';
/** A named signal for ontopic on A1 in T1, whose chain is depth 3 with fangame and ontopic among its authors. */
const deepThread = (keep: number): World => ({ keep, named: [{ staff: ONTOPIC, act: A1, thread: T1 }],
  chains: [{ act: A1, thread: T1, depth: 3, authors: [FANGAME, ONTOPIC, 'someone'], reaim: null }] });

test('keep at its least: quality-control, who is not among the chain\'s authors, keeps a chain pick in the thread quoting the chain\'s post, and its spend is of the chain trigger', async () => {
  drawIsAbove();
  const d = fakeDb(deepThread(LEAST));
  const m = fakeModels();
  const out = await run(d, m);
  assert.deepEqual(out.kept, [QC]);
  const picks = keptOf(d, QC);
  assert.equal(picks.length, 1, JSON.stringify(d.of('keep_pick')));
  assert.equal(picks[0]!.trigger, 'chain');
  assert.equal(picks[0]!.thread, T1);
  assert.equal(picks[0]!.quoting, A1);
  assert.equal(picks[0]!.act, A1);
  assert.equal(picks[0]!.subject ?? null, null);
  assert.equal(picks[0]!.mustSpin ?? false, false);
  assert.deepEqual(keptOf(d, FANGAME), [], 'an author of the chain is not pulled into it');
  assert.deepEqual(keptOf(d, ONTOPIC), [], 'and the author whose own pick was backed off keeps none');
  assert.equal(m.chats.length, 1);
  assert.equal(m.chats[0]!.staff, QC);
  assert.ok(m.chats[0]!.system.includes(CHAIN_REASON), 'the prompt says why');
  assert.deepEqual(d.of('write_staff_act').map((a) => [a.staff_key, a.thread, a.target]), [[QC, T1, A1]]);
  assert.deepEqual(d.state.spends.map((s) => [s.staff, s.trigger]), [[QC, 'chain']]);
});

test('[holds] with keep 1 no chain pick is kept: the day is the day of today', async () => {
  const d = fakeDb(deepThread(1));
  const out = await run(d, fakeModels());
  assert.deepEqual(out.kept, [ONTOPIC]);
  assert.deepEqual(keptOf(d, QC), []);
  assert.ok(d.of('keep_pick').every((a) => (a.pick as { trigger: string }).trigger !== 'chain'));
});

test('[holds] a chain of depth 1 pulls no one: no chain pick is kept and none is spent, at the least keep', async () => {
  const d = fakeDb({ keep: LEAST, named: [{ staff: ONTOPIC, act: A1, thread: T1 }], chains: [{ act: A1, thread: T1, depth: 1, authors: [FANGAME], reaim: null }] });
  await run(d, fakeModels());
  assert.deepEqual(keptOf(d, QC), []);
  assert.deepEqual(keptOf(d, FANGAME), []);
  assert.equal(d.state.spends.some((s) => s.trigger === 'chain'), false);
});
