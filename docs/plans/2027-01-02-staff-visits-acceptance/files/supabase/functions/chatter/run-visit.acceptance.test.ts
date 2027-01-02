// A visit, start to end: `runVisit` with a fake database and fake models, on Divided World's instance with reactions on.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runVisit } from './visit.ts';
import type { PoolPick } from '../../../engine/system/pool.ts';
import { DatabaseError } from '../_shared/rpc.ts';
import { instance as dividedWorld } from '../../../instances/divided-world/index.ts';

const SLOT = '2026-11-04T17:37:00.000Z';
const DAY = '2026-11-04';
const at = (hhmm: string) => `${DAY}T${hhmm}:00.000Z`;
const FANGAME = 'fangame';
const GENERAL = '11111111-1111-4111-8111-111111111111';
const T1 = '33333333-3333-4333-8333-333333333331';
const T2 = '33333333-3333-4333-8333-333333333332';
const A2 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2';
const B3 = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb3';
const she = { subject: 'she', object: 'her', determiner: 'her', possessive: 'hers', reflexive: 'herself', plural: false };

type Input = Parameters<typeof runVisit>[0];
const withReactions = (reactions: boolean, base = dividedWorld) => ({ ...base, settings: { ...base.settings, pool: { ...base.settings.pool, reactions } } }) as Input['instance'];
const pick = (o: Partial<PoolPick> = {}): PoolPick => ({ staff: FANGAME, office: 'member', trigger: 'named', thread: T1, quoting: A2, act: A2, subject: null, startThread: false, cardSlot: false, mustSpin: false, reaimed: false, ...o });

/** Each thread's newest post is a player's: its number, Act and words. */
const THREADS = { [T1]: { seq: 2, act: A2, body: 'ALPHA-BODY is what I think.', title: 'Thread Alpha' }, [T2]: { seq: 3, act: B3, body: 'BRAVO-BODY is what I think.', title: 'Thread Bravo' } };

interface World {
  claim?: boolean;
  queueThrows?: boolean;
  /** The index says the persona cannot post in T2. */
  closed?: boolean;
}

function fakeDb(w: World, log: string[]) {
  const calls: { fn: string; args: Record<string, any> }[] = [];
  let n = 0;
  const row = (thread: keyof typeof THREADS) => ({
    thread, title: THREADS[thread]!.title, board: 'General Discussion', starter: 'Ann', yours: false, posts: thread === T1 ? 2 : 3, fresh: 1, lastBy: 'Bo', lastAt: Date.parse(at('16:00')), lastAct: THREADS[thread]!.act, reactions: 0, unreacted: true, closed: (w.closed ?? false) && thread === T2,
  });
  const db: Input['db'] = {
    async rpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
      calls.push({ fn, args });
      log.push(fn);
      switch (fn) {
        case 'claim_staff_visit': return (w.claim ?? true) as T;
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
        case 'staff_diary': case 'staff_loose_ends': case 'staff_notes_recent': case 'on_system_board': case 'left_by_staff': case 'pool_chains': case 'owed_answer': return [] as T;
        case 'pool_signals': return { named: [], quoted: [], legacy: [], reversals: [], handovers: [], hot: [], tallies: [] } as T;
        case 'pool_week': return { spent: 0, threads: 0, today: [] } as T;
        case 'kept_picks': return [] as T;
        case 'pool_chars_today': case 'turn_chars_since': case 'post_effects_up': return 0 as T;
        case 'thread_place': return GENERAL as T;
        case 'staff_career': return { led: [], offices: [] } as T;
        case 'character_faces': return {} as T;
        case 'staff_may_react': return args.acts as T;
        case 'queue_staff_reactions': {
          if (w.queueThrows) throw new DatabaseError('queue_staff_reactions: no', '22023', 400);
          return (args.rows as unknown[]).length as T;
        }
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

type Chat = { duty: string; system: string; messages: { content: string }[]; schema: any };
const seen = (c: Chat) => `${c.system}\n${c.messages.map((m) => m.content).join('\n')}`;
const threadOf = (c: Chat): string | null => (seen(c).includes('ALPHA-BODY') ? T1 : seen(c).includes('BRAVO-BODY') ? T2 : null);
/** The number of a thread's newest post, as the call's schema asks for it. */
const toOf = (c: Chat, thread: string) => { const n = THREADS[thread as keyof typeof THREADS]!.seq; return c.schema.properties.to?.type === 'string' ? String(n) : n; };
const quiet = { choice: 'quiet', words: '', reactions: [] };
const reply = (c: Chat) => { const t = threadOf(c)!; return { choice: 'reply', words: `Words in ${t === T1 ? 'Alpha' : 'Bravo'}.`, to: toOf(c, t), reactions: [] }; };
const fireOn = (c: Chat) => [{ on: String(THREADS[threadOf(c) as keyof typeof THREADS]!.seq), feeling: 'fire' }];

interface Run extends World {
  browse?: unknown;
  chatter?: (c: Chat) => unknown;
  pick?: PoolPick | null;
  threadsLeft?: number;
  instance?: Input['instance'];
}

async function visit(r: Run = {}) {
  const log: string[] = [];
  const d = fakeDb(r, log);
  const chats: Chat[] = [];
  const models: Input['models'] = {
    async chat(request: any) {
      chats.push(request);
      log.push(`chat:${request.duty}`);
      const value = request.duty === 'browse' ? (r.browse ?? { open: [2] }) : (r.chatter ?? (() => quiet))(request);
      if (value instanceof Error) throw value;
      return { value, usage: {}, provider: 'fake', model: 'fake', trims: [], retries: 0, costMicrodollars: 0 } as any;
    },
    async complete() { throw new Error('a visit is never made on the old voice'); },
  };
  const record = await runVisit({
    db: d.db, models, instance: r.instance ?? withReactions(true),
    context: { season: { startsAt: Date.parse('2026-10-01T00:00:00Z'), endsAt: Date.parse('2026-12-30T00:00:00Z') }, boss: null, predecessor: null, offices: { [FANGAME]: 'member' }, characters: {}, boards: { [GENERAL]: 'general' } },
    staff: FANGAME, session: { id: 7, startsAt: at('17:30'), endsAt: at('18:15') }, day: DAY, clock: () => Date.parse(SLOT), room: () => true,
    pick: r.pick ?? null, threadsLeft: r.threadsLeft ?? 1, cardRoom: false, publish: () => {},
  });
  const posts = () => [...d.of('write_staff_act'), ...d.of('write_staff_spin'), ...d.of('write_staff_thread')];
  const queued = () => d.of('queue_staff_reactions').flatMap((a) => a.rows as { act: string; kind: string }[]);
  const browses = () => chats.filter((c) => c.duty === 'browse');
  const threads = () => chats.filter((c) => c.duty === 'chatter');
  return { record, d, chats, log, posts, queued, browses, threads };
}
const finished = (v: Awaited<ReturnType<typeof visit>>) => {
  assert.equal(v.d.of('finish_staff_visit').length, 1);
  assert.equal(v.d.of('finish_staff_visit')[0]!.in_session, 7);
};

test('with no post to spend it claims, browses, and reads only the thread it opens', async () => {
  const v = await visit();
  assert.equal(v.d.of('claim_staff_visit').length, 1);
  assert.equal(v.d.of('claim_staff_visit')[0]!.in_session, 7);
  assert.equal(v.browses().length, 1);
  assert.equal(v.threads().length, 1);
  assert.ok(v.log.indexOf('claim_staff_visit') < v.log.indexOf('chat:browse'));
  assert.ok(v.log.indexOf('chat:browse') < v.log.indexOf('chat:chatter'));
  const read = v.d.of('pool_read').map((a) => a.in_thread);
  assert.ok(read.length > 0 && read.every((t) => t === T2), JSON.stringify(read));
  assert.equal(v.record.status, 'visited');
  assert.equal(v.record.staff, FANGAME);
  assert.equal(v.record.session, 7);
  assert.deepEqual(v.record.opened, [T2]);
  finished(v);
});

test('a reaction in a thread is queued, and nothing is posted', async () => {
  const v = await visit({ chatter: (c) => ({ reactions: fireOn(c) }) });
  assert.deepEqual(v.queued().map((q) => [q.act, q.kind]), [[B3, 'fire']]);
  assert.equal(v.d.of('queue_staff_reactions')[0]!.staff_key, FANGAME);
  assert.equal(v.d.of('queue_staff_reactions')[0]!.in_session, 7);
  assert.equal(v.record.reacted, 1);
  assert.equal(v.posts().length, 0);
});

test('with no post to spend, a reply in the answer is not posted', async () => {
  const v = await visit({ chatter: reply });
  assert.equal(v.threads().length, 1);
  assert.equal(v.posts().length, 0);
  assert.equal(v.d.of('record_pool_spend').length, 0);
});

test('a post to spend goes where the persona replies, and is spent on the day', async () => {
  const v = await visit({ pick: pick(), chatter: reply });
  assert.equal(v.posts().length, 1);
  const act = v.d.of('write_staff_act');
  assert.equal(act.length, 1);
  assert.equal(act[0]!.kind, 'post');
  assert.equal(act[0]!.thread, T2);
  assert.equal(act[0]!.payload.body, 'Words in Bravo.');
  assert.equal(act[0]!.payload.pool, DAY);
  const spend = v.d.of('record_pool_spend');
  assert.equal(spend.length, 1);
  assert.deepEqual([spend[0]!.on_day, spend[0]!.of_staff, spend[0]!.by_trigger, spend[0]!.post], [DAY, FANGAME, 'named', 'act-1']);
  assert.equal(v.record.post, 'act-1');
});

test('replying in two threads writes only the first, and still queues the second\'s reactions', async () => {
  const v = await visit({ pick: pick(), browse: { open: [1, 2] }, chatter: (c) => ({ ...reply(c), reactions: fireOn(c) }) });
  assert.deepEqual(v.d.of('write_staff_act').map((a) => a.thread), [T1]);
  assert.equal(v.posts().length, 1);
  assert.equal(v.d.of('record_pool_spend').length, 1);
  assert.deepEqual(v.queued().map((q) => q.act).sort(), [A2, B3]);
  assert.deepEqual(v.record.opened, [T1, T2]);
});

test('quiet in both threads: no post and no spend, and the visit is made', async () => {
  const v = await visit({ pick: pick(), browse: { open: [1, 2] } });
  assert.equal(v.threads().length, 2);
  assert.equal(v.posts().length, 0);
  assert.equal(v.d.of('record_pool_spend').length, 0);
  assert.equal(v.record.status, 'visited');
});

test('opening nothing asks no thread, and the visit is finished', async () => {
  const v = await visit({ browse: { open: [] } });
  assert.equal(v.browses().length, 1);
  assert.equal(v.threads().length, 0);
  assert.deepEqual(v.record.opened, []);
  finished(v);
});

test('a visit already claimed is skipped with no model call', async () => {
  const v = await visit({ claim: false });
  assert.equal(v.record.status, 'skipped');
  assert.equal(v.chats.length, 0);
});

test('with reactions off and no post to spend, nothing is claimed and no model is called', async () => {
  const v = await visit({ instance: withReactions(false) });
  assert.equal(v.record.status, 'skipped');
  assert.equal(v.d.of('claim_staff_visit').length, 0);
  assert.equal(v.chats.length, 0);
});

test('with reactions off and a post to spend, the visit runs and offers and queues none', async () => {
  const v = await visit({ instance: withReactions(false), pick: pick(), chatter: (c) => ({ ...reply(c), reactions: fireOn(c) }) });
  assert.equal(v.record.status, 'visited');
  assert.equal(v.posts().length, 1);
  assert.equal(v.chats.length, 2);
  for (const c of v.chats) assert.ok(!('reactions' in c.schema.properties));
  assert.equal(v.d.of('queue_staff_reactions').length, 0);
});

test('a browse answer that cannot be used rejects the visit: no post, no spend, and it is finished', async () => {
  const v = await visit({ pick: pick(), browse: {} });
  assert.equal(v.record.status, 'rejected');
  assert.equal(v.threads().length, 0);
  assert.equal(v.posts().length, 0);
  assert.equal(v.d.of('record_pool_spend').length, 0);
  finished(v);
});

test('a thread\'s call failing does not stop the next thread', async () => {
  const v = await visit({ browse: { open: [1, 2] }, chatter: (c) => (threadOf(c) === T1 ? new Error('the model is down') : quiet) });
  assert.deepEqual(v.threads().map(threadOf), [T1, T2]);
  assert.ok(v.d.of('pool_read').some((a) => a.in_thread === T2));
});

test('the queue failing leaves the post written and spent', async () => {
  const v = await visit({ pick: pick(), queueThrows: true, chatter: (c) => ({ ...reply(c), reactions: fireOn(c) }) });
  assert.equal(v.d.of('queue_staff_reactions').length, 1);
  assert.equal(v.d.of('write_staff_act').length, 1);
  assert.equal(v.d.of('record_pool_spend').length, 1);
});

test('starting a thread spins it off the pick\'s Act, is spent as a start, and no later thread gets a reply', async () => {
  const v = await visit({
    pick: pick({ startThread: true }), browse: { open: [2], start: true },
    chatter: (c) => ({ choice: 'reply', words: 'Spun words.', title: 'A spun title', to: toOf(c, threadOf(c) ?? T1), reactions: [] }),
  });
  assert.ok('start' in v.browses()[0]!.schema.properties);
  assert.equal(v.d.of('write_staff_spin').length, 1);
  assert.equal(v.d.of('write_staff_spin')[0]!.origin, A2);
  assert.equal(v.d.of('write_staff_act').length, 0);
  assert.equal(v.d.of('write_staff_thread').length, 0);
  assert.equal(v.d.of('record_pool_spend').length, 1);
  assert.equal(v.d.of('record_pool_spend')[0]!.started, true);
  assert.equal(v.record.startedThread, true);
});

test('in a thread it cannot post in, the persona is asked only for reactions, and nothing is posted', async () => {
  const v = await visit({ pick: pick(), closed: true, chatter: (c) => ({ choice: 'reply', words: 'Words.', reactions: fireOn(c) }) });
  assert.equal(v.threads().length, 1);
  const asked = v.threads()[0]!.schema.properties;
  assert.ok('reactions' in asked && !('choice' in asked), JSON.stringify(Object.keys(asked)));
  assert.equal(v.posts().length, 0);
  assert.deepEqual(v.queued().map((q) => q.act), [B3]);
});

test('with no thread left in the week, starting one is not offered', async () => {
  const v = await visit({ pick: pick({ startThread: true }), threadsLeft: 0, browse: { open: [] } });
  assert.equal(v.browses().length, 1);
  assert.ok(!('start' in v.browses()[0]!.schema.properties));
});

test('a persona on the old voice is skipped with no model call', async () => {
  const oldVoice = { ...dividedWorld, system: { ...dividedWorld.system, roster: dividedWorld.system.roster.map((p) => (p.key === FANGAME ? { ...p, voice: 'oldVoice' as const } : p)) } };
  const v = await visit({ instance: withReactions(true, oldVoice as typeof dividedWorld), pick: pick() });
  assert.equal(v.record.status, 'skipped');
  assert.equal(v.chats.length, 0);
});
