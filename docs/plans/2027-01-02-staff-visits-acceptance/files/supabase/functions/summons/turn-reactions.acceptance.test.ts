// A summoned reply leaves reactions: a turn run through `runSummons`, with a fake database and fake models, on Divided World's instance with `pool.reactions` set.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runSummons } from './core.ts';
import { DatabaseError } from '../_shared/rpc.ts';
import { instance as dividedWorld } from '../../../instances/divided-world/index.ts';

const SLOT = '2026-11-04T17:37:00.000Z';
const DAY = '2026-11-04';
const at = (hhmm: string) => `${DAY}T${hhmm}:00.000Z`;
const FANGAME = 'fangame';
const GENERAL = '11111111-1111-4111-8111-111111111111';
const T1 = '33333333-3333-4333-8333-333333333331';
const R1 = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1';
const she = { subject: 'she', object: 'her', determiner: 'her', possessive: 'hers', reflexive: 'herself', plural: false };

interface World {
  /** `pool.reactions` in the settings row; undefined leaves it out, of the row and of the code's settings. */
  setting?: boolean;
  /** What staff_may_react answers, or throws. */
  may?: string[] | Error;
  queueThrows?: boolean;
}

function fakeDb(w: World) {
  const calls: { fn: string; args: Record<string, any> }[] = [];
  const answered = new Set<string>();
  const { reactions: _theirs, ...codePool } = dividedWorld.settings.pool as typeof dividedWorld.settings.pool & { reactions?: boolean };
  const instance = { ...dividedWorld, settings: { ...dividedWorld.settings, pool: codePool } } as typeof dividedWorld;
  const pool = { ...codePool, sessions: { ...codePool.sessions, perDay: 0 }, ...(w.setting === undefined ? {} : { reactions: w.setting }) };
  const db: Parameters<typeof runSummons>[0] = {
    async rpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
      calls.push({ fn, args });
      switch (fn) {
        case 'instance_settings': return { economy: dividedWorld.settings.economy, systemEnabled: true, pool } as T;
        case 'sessions_awake': return [{ staff: FANGAME, session: 1, spent: 0, spentByThread: {}, startsAt: at('17:30'), endsAt: at('18:15') }] as T;
        case 'sessions_day': return [{ staff: FANGAME, session: 1, startsAt: at('17:30'), endsAt: at('18:15') }] as T;
        case 'pool_context': return { season: { startsAt: Date.parse('2026-10-01T00:00:00Z'), endsAt: Date.parse('2026-12-30T00:00:00Z') }, boss: null, predecessor: null, offices: { [FANGAME]: 'member' }, characters: {}, boards: { [GENERAL]: 'general' } } as T;
        case 'turn_chars_since': return 0 as T;
        case 'pool_waiting': return (answered.has(R1) ? [] : [{ staff: FANGAME, thread: T1, heat: 0, replies: [{ act: R1, author: 'char-1', at: at('16:00') }] }]) as T;
        case 'pool_read':
          return { title: 'A thread', self: `self-${FANGAME}`, posts: [
            { act: 'opener', seq: 1, at: at('09:00'), author: 'ann', name: 'Ann', pronouns: she, body: 'Hello there.', replyTo: null, quotes: [] },
            { act: 'own-post', seq: 2, at: at('10:00'), author: `self-${FANGAME}`, name: FANGAME, pronouns: null, body: 'My earlier words.', replyTo: null, quotes: [] },
            { act: R1, seq: 3, at: at('16:00'), author: 'char-1', name: 'Bo', pronouns: null, body: 'A reply for you.', replyTo: 'own-post', quotes: [] },
          ] } as T;
        case 'pool_record': return { moves: [], rules: [], order: null } as T;
        case 'staff_points_latest': case 'staff_memory_latest': case 'staff_day_last': case 'staff_memory_at': return null as T;
        case 'staff_diary': case 'staff_loose_ends': case 'staff_notes_recent': case 'on_system_board': case 'owed_answer': return [] as T;
        case 'open_request': return false as T;
        case 'thread_place': return GENERAL as T;
        case 'staff_career': return { led: [], offices: [] } as T;
        case 'character_faces': return {} as T;
        case 'post_effects_up': return 0 as T;
        case 'record_turn_attempt': return 1 as T;
        case 'record_staff_call': return { recorded: true } as T;
        case 'write_staff_note': return 1 as T;
        case 'write_staff_turn': {
          for (const a of args['answers'] as string[]) answered.add(a);
          return { turn: 1, post: { id: 'turn-post-1' } } as T;
        }
        case 'staff_may_react': {
          const may = w.may ?? [R1];
          if (may instanceof Error) throw may;
          return may as T;
        }
        case 'left_by_staff': return [] as T;
        case 'queue_staff_reactions': {
          if (w.queueThrows) throw new DatabaseError('queue_staff_reactions: no', '22023', 400);
          return (args.rows as unknown[]).length as T;
        }
        default: throw new DatabaseError(`the fake database has no ${fn}`, '42883', 500);
      }
    },
  };
  return { db, instance, calls, of: (fn: string) => calls.filter((c) => c.fn === fn).map((c) => c.args), index: (fn: string) => calls.findIndex((c) => c.fn === fn) };
}

async function turn(w: World, answer: Record<string, unknown> = { words: 'Fair point.' }) {
  const d = fakeDb(w);
  const chats: { system: string; schema: any }[] = [];
  const models: Parameters<typeof runSummons>[1] = {
    async chat(r: any) {
      chats.push(r);
      return { value: answer, usage: {}, provider: 'fake', model: 'fake', trims: [], retries: 0, costMicrodollars: 0 } as any;
    },
    async complete() { throw new Error('FanGaME is a chat voice'); },
  };
  const out = await runSummons(d.db, models, d.instance, SLOT, () => Date.parse(SLOT));
  assert.equal(out.status, 'ok');
  assert.equal(chats.length, 1);
  const turns = (out as Extract<typeof out, { status: 'ok' }>).turns;
  assert.equal(turns.length, 1);
  return { d, chat: chats[0]!, record: turns[0]! };
}
const offered = (chat: { schema: any }) => 'reactions' in chat.schema.properties;
const fire = { words: 'Fair point.', reactions: [{ on: '3', feeling: 'fire' }] };

test('with reactions on, the call offers them and names the reply by its number', async () => {
  const { chat } = await turn({ setting: true });
  assert.ok(offered(chat), 'the schema has reactions');
  assert.ok(chat.system.includes('#3'), chat.system);
});

test('a reaction in the answer is queued after the turn is written, for the visit, at a time up to an hour past its end', async () => {
  const { d, record } = await turn({ setting: true }, fire);
  assert.equal(record.status, 'taken');
  assert.equal(d.of('write_staff_turn').length, 1);
  const queued = d.of('queue_staff_reactions');
  assert.equal(queued.length, 1);
  assert.ok(d.index('write_staff_turn') < d.index('queue_staff_reactions'));
  assert.equal(queued[0]!.staff_key, FANGAME);
  assert.equal(queued[0]!.in_session, 1);
  assert.equal(queued[0]!.rows.length, 1);
  const row = queued[0]!.rows[0];
  assert.equal(row.act, R1);
  assert.equal(row.kind, 'fire');
  const when = Date.parse(row.at);
  assert.ok(when >= Date.parse(SLOT) && when <= Date.parse(at('19:15')), String(row.at));
});

test('an answer with no reactions writes the turn and queues nothing', async () => {
  const { d, chat, record } = await turn({ setting: true });
  assert.ok(offered(chat));
  assert.equal(record.status, 'taken');
  assert.equal(d.of('write_staff_turn').length, 1);
  assert.equal(d.of('queue_staff_reactions').length, 0);
});

test('the queue failing leaves the turn taken', async () => {
  const { d, record } = await turn({ setting: true, queueThrows: true }, fire);
  assert.equal(d.of('queue_staff_reactions').length, 1);
  assert.equal(record.status, 'taken');
});

test('the gate failing, or answering nothing, offers no reactions and the turn is taken', async () => {
  for (const may of [new DatabaseError('staff_may_react: no', '22023', 400), [] as string[]]) {
    const { d, chat, record } = await turn({ setting: true, may });
    assert.equal(d.of('staff_may_react').length, 1);
    assert.ok(!offered(chat));
    assert.equal(record.status, 'taken');
    assert.equal(d.of('queue_staff_reactions').length, 0);
  }
});

test('with reactions off or not set, neither function is called and none are offered; on, they are', async () => {
  for (const setting of [false, undefined]) {
    const { d, chat, record } = await turn({ setting }, fire);
    assert.equal(record.status, 'taken');
    assert.ok(!offered(chat), String(setting));
    assert.equal(d.of('staff_may_react').length + d.of('queue_staff_reactions').length, 0, String(setting));
  }
  const on = await turn({ setting: true }, fire);
  assert.ok(offered(on.chat));
  assert.equal(on.d.of('staff_may_react').length, 1);
});
