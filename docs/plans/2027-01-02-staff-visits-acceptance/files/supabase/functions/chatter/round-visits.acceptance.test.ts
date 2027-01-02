// The round runs visits: `runChatter` on a day already started, with a fake database and fake models, on Divided World's instance.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runChatter } from './core.ts';
import { DatabaseError } from '../_shared/rpc.ts';
import { instance as dividedWorld } from '../../../instances/divided-world/index.ts';

const SLOT = '2026-11-04T17:37:00.000Z';
const DAY = '2026-11-04';
const at = (hhmm: string) => `${DAY}T${hhmm}:00.000Z`;
const FANGAME = 'fangame';
const ONTOPIC = 'ontopic';
const GENERAL = '11111111-1111-4111-8111-111111111111';
const T1 = '33333333-3333-4333-8333-333333333331';
const T2 = '33333333-3333-4333-8333-333333333332';
const A2 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2';
const B3 = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb3';
const she = { subject: 'she', object: 'her', determiner: 'her', possessive: 'hers', reflexive: 'herself', plural: false };

type Runner = Parameters<typeof runChatter>;
const THREADS = { [T1]: { seq: 2, act: A2, body: 'ALPHA-BODY is what I think.', title: 'Thread Alpha' }, [T2]: { seq: 3, act: B3, body: 'BRAVO-BODY is what I think.', title: 'Thread Bravo' } };
/** FanGaME's kept pick of the day: a reply in T1. */
const KEPT = { staff: FANGAME, pick: { staff: FANGAME, office: 'member', trigger: 'named', thread: T1, quoting: A2, act: A2, subject: null, startThread: false, cardSlot: false, mustSpin: false, reaimed: false } };

interface World {
  kept?: boolean;
  /** The day's visits: [staff, session, from, to] as HH:MM. */
  visits?: [string, number, string, string][];
  oldVoice?: boolean;
  claimThrows?: boolean;
  /** An open pitch of ONTOPIC's. */
  pitch?: boolean;
}

function fakeDb(w: World) {
  const calls: { fn: string; args: Record<string, any> }[] = [];
  const sessions = (w.visits ?? []).map(([staff, session, from, to]) => ({ staff, session, startsAt: at(from), endsAt: at(to) }));
  let n = 0;
  const row = (thread: keyof typeof THREADS) => ({
    thread, title: THREADS[thread]!.title, board: 'General Discussion', starter: 'Ann', yours: false, posts: THREADS[thread]!.seq, fresh: 1, lastBy: 'Bo', lastAt: Date.parse(at('16:00')), lastAct: THREADS[thread]!.act, reactions: 0, unreacted: true, closed: false,
  });
  const db: Runner[0] = {
    async rpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
      calls.push({ fn, args });
      switch (fn) {
        case 'instance_settings': return { economy: dividedWorld.settings.economy, systemEnabled: true, pool: { ...dividedWorld.settings.pool, reactions: true, sessions: { ...dividedWorld.settings.pool.sessions, perDay: 0 } } } as T;
        case 'claim_pool_round': return 'round-0001' as T;
        case 'claim_pool_run': return 'run-0001' as T;
        case 'pool_day_started': return true as T;
        case 'sessions_day': return sessions as T;
        case 'kept_picks': return (w.kept && args.on_day === DAY ? [KEPT] : []) as T;
        case 'pool_context':
          return { season: { startsAt: Date.parse('2026-10-01T00:00:00Z'), endsAt: Date.parse('2026-12-30T00:00:00Z') }, boss: null, predecessor: null, offices: { [FANGAME]: 'member', [ONTOPIC]: 'member' }, characters: {}, boards: { [GENERAL]: 'general' } } as T;
        case 'pool_week': return { spent: 0, threads: 0, today: [] } as T;
        case 'pool_signals': return { named: [], quoted: [], legacy: [], reversals: [], handovers: [], hot: [], tallies: [] } as T;
        case 'claim_staff_visit': if (w.claimThrows) throw new DatabaseError('claim_staff_visit: no', '22023', 400); return true as T;
        case 'finish_staff_visit': return null as T;
        case 'staff_index': return [row(T1), row(T2)] as T;
        case 'pool_read': {
          const t = THREADS[args.in_thread as keyof typeof THREADS]!;
          return { title: t.title, self: `self-${FANGAME}`, posts: [
            { act: `opener-${String(args.in_thread)}`, seq: 1, at: at('09:00'), author: 'ann', name: 'Ann', pronouns: she, body: 'Hello there.', replyTo: null, quotes: [] },
            { act: t.act, seq: t.seq, at: at('16:00'), author: 'char-1', name: 'Bo', pronouns: null, body: t.body, replyTo: null, quotes: [] },
          ] } as T;
        }
        case 'pool_thread': return { title: 'A thread', posts: [] } as T;
        case 'pool_record': return { moves: [], rules: [], order: null } as T;
        case 'staff_points_latest': case 'staff_memory_latest': case 'staff_day_last': case 'staff_memory_at': case 'card_target_reach': return null as T;
        case 'staff_diary': case 'staff_loose_ends': case 'staff_notes_recent': case 'on_system_board': case 'left_by_staff': case 'pool_orphans': case 'pool_chains': case 'pool_waiting': case 'sessions_awake': case 'owed_answer': return [] as T;
        case 'open_pitches': return (w.pitch ? [{ id: 1, staff: ONTOPIC, board: 'general', subject: 'Whether the board needs a clock', source_kind: null, source_text: null, at: at('12:00') }] : []) as T;
        case 'write_pitch_thread': return { status: 'written', board: 'general', thread: { id: T2 }, act: { id: `act-${++n}` } } as T;
        case 'pitch_boards': return [{ slug: 'general', name: 'General Discussion' }] as T;
        case 'pitches_left': return 2 as T;
        case 'pool_chars_today': case 'turn_chars_since': case 'post_effects_up': return 0 as T;
        case 'thread_place': return GENERAL as T;
        case 'staff_career': return { led: [], offices: [] } as T;
        case 'character_faces': return {} as T;
        case 'staff_may_react': return args.acts as T;
        case 'queue_staff_reactions': return (args.rows as unknown[]).length as T;
        case 'write_staff_act': return { id: `act-${++n}` } as T;
        case 'write_staff_spin': case 'write_staff_thread': return { act: { id: `act-${++n}` } } as T;
        case 'write_staff_note': return 1 as T;
        case 'record_pool_spend': return null as T;
        case 'record_staff_call': return { recorded: true } as T;
        default: throw new DatabaseError(`the fake database has no ${fn}`, '42883', 500);
      }
    },
  };
  return { db, calls, of: (fn: string) => calls.filter((c) => c.fn === fn).map((c) => c.args) };
}

type Chat = { duty: string; staff: string; system: string; messages: { content: string }[]; schema: any };
const threadOf = (c: Chat) => ([c.system, ...c.messages.map((m) => m.content)].join('\n').includes('ALPHA-BODY') ? T1 : T2);

async function round(w: World, open: number[] = []) {
  const d = fakeDb(w);
  const chats: Chat[] = [];
  const models: Runner[1] = {
    async chat(r: any) {
      chats.push(r);
      const n = THREADS[threadOf(r)]!.seq;
      const value = r.duty === 'browse' ? { open } : 'decision' in (r.schema.properties ?? {}) ? { decision: 'write', title: 'A clock', words: 'We need a clock.', reason: '' } : { choice: 'reply', words: 'A reply.', to: r.schema.properties?.to?.type === 'string' ? String(n) : n, reactions: [] };
      return { value, usage: {}, provider: 'fake', model: 'fake', trims: [], retries: 0, costMicrodollars: 0 } as any;
    },
    async complete() { return { value: 'A reply.', usage: {}, provider: 'fake', model: 'fake', trims: [], retries: 0, costMicrodollars: 0 } as any; },
  };
  const instance = w.oldVoice
    ? ({ ...dividedWorld, system: { ...dividedWorld.system, roster: dividedWorld.system.roster.map((p) => (p.key === FANGAME ? { ...p, voice: 'oldVoice' as const } : p)) } } as typeof dividedWorld)
    : dividedWorld;
  const out = await runChatter(d.db, models, instance, SLOT, () => Date.parse(SLOT));
  assert.equal(out.status, 'ok', JSON.stringify(out));
  const posts = () => [...d.of('write_staff_act'), ...d.of('write_staff_spin'), ...d.of('write_staff_thread')];
  return { d, chats, posts };
}
const open = (staff = FANGAME, session = 1): [string, number, string, string] => [staff, session, '17:30', '18:15'];

test('a visit open at the slot with no kept pick is claimed and browses', async () => {
  const r = await round({ visits: [open()] });
  assert.deepEqual(r.d.of('claim_staff_visit').map((a) => a.in_session), [1]);
  assert.equal(r.chats.filter((c) => c.duty === 'browse').length, 1);
});

test('a kept pick waits on the visit: opening nothing posts and spends nothing', async () => {
  const r = await round({ kept: true, visits: [open()] });
  assert.equal(r.d.of('claim_staff_visit').length, 1);
  assert.equal(r.posts().length, 0);
  assert.equal(r.d.of('record_pool_spend').length, 0);
});

test('the one post goes in the thread the persona opens and replies in, not the pick\'s, and is spent on the day', async () => {
  const r = await round({ kept: true, visits: [open()] }, [2]);
  assert.equal(r.posts().length, 1);
  assert.deepEqual(r.d.of('write_staff_act').map((a) => a.thread), [T2]);
  assert.deepEqual(r.d.of('record_pool_spend').map((a) => [a.on_day, a.of_staff]), [[DAY, FANGAME]]);
});

test('a persona whose visit is still to come calls no model and posts nothing, while another\'s open visit runs', async () => {
  const r = await round({ kept: true, visits: [[FANGAME, 1, '19:00', '20:00'], open(ONTOPIC, 2)] });
  assert.deepEqual(r.d.of('claim_staff_visit').map((a) => a.in_session), [2]);
  assert.deepEqual(r.chats.filter((c) => c.staff === FANGAME), []);
  assert.equal(r.posts().length, 0);
});

test('a kept pick unspent when the day\'s visits are over calls no model and posts nothing', async () => {
  const r = await round({ kept: true, visits: [[FANGAME, 1, '13:00', '14:00']] });
  assert.equal(r.chats.length, 0);
  assert.equal(r.posts().length, 0);
  assert.equal(r.d.of('record_pool_spend').length, 0);
});

test('a visit that cannot be claimed stops neither the round nor another persona\'s pitch', async () => {
  const r = await round({ visits: [open(), open(ONTOPIC, 2)], claimThrows: true, pitch: true });
  assert.ok(r.d.of('claim_staff_visit').length >= 1);
  assert.equal(r.d.of('write_pitch_thread').length, 1);
  assert.equal(r.posts().length, 0);
});

test('[holds] a kept pick of a persona with no visit on the day is written in the pick\'s own thread', async () => {
  const r = await round({ kept: true });
  assert.deepEqual(r.d.of('write_staff_act').map((a) => a.thread), [T1]);
});

test('[holds] a kept pick of a persona on the old voice, with a visit open, is written in the pick\'s own thread', async () => {
  const r = await round({ kept: true, visits: [open()], oldVoice: true });
  assert.deepEqual(r.d.of('write_staff_act').map((a) => a.thread), [T1]);
});
