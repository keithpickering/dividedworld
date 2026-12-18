import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runChatter } from './core.ts';
import { PITCH_RULE, pitchSchema } from '../../../engine/system/chatter.ts';
import { DatabaseError } from '../_shared/rpc.ts';
import { instance as dividedWorld } from '../../../instances/divided-world/index.ts';

// A Wednesday, as the existing round tests have it.
const SLOT = '2026-11-04T17:37:00.000Z';
const DAY = '2026-11-04';
const MIN = 60_000;
const at = (hhmm: string) => Date.parse(`${DAY}T${hhmm}:00Z`);

// Divided World's personas, all on the chat voice: fangame's beats are ['general'], ontopic's ['pointless-post-palace'].
const FANGAME = 'fangame';
const ONTOPIC = 'ontopic';
const QC = 'quality-control';
const GENERAL = '11111111-1111-4111-8111-111111111111';
const CORNER = '22222222-2222-4222-8222-222222222222';

type Runner = Parameters<typeof runChatter>;
type Pitch = { id: number; meeting: number; staff: string; board: string; subject: string; interest: string; source_kind: string | null; source_text: string | null; at: string };
const pitch = (id: number, o: Partial<Pitch> = {}): Pitch => ({ id, meeting: id, staff: FANGAME, board: 'fan-corner', subject: 'Is SMB3 overrated?', interest: 'platformers', source_kind: null, source_text: null, at: `2026-11-0${id}T09:00:00.000Z`, ...o });

interface World {
  pitches?: Pitch[];
  /** The sessions already drawn for the day: [staff, from, to] as HH:MM. The day's first round has then passed. */
  sessions?: [string, string, string][];
  boards?: Record<string, string>;
  /** What write_pitch_thread answers in place of writing (the database's own refusal to write). */
  writeAnswer?: Record<string, unknown>;
  /** The pitch was taken by another round: the database refuses with 55000. */
  taken?: 'write' | 'pass';
  /** write_staff_note fails with a database error. */
  noteFails?: boolean;
}

function fakeDb(w: World = {}) {
  const calls: { fn: string; args: Record<string, any> }[] = [];
  const open = [...(w.pitches ?? [])];
  const sessions = (w.sessions ?? []).map(([staff, from, to], i) => ({ staff, session: i + 1, startsAt: new Date(at(from)).toISOString(), endsAt: new Date(at(to)).toISOString() }));
  const threads: { id: string; act: string; pitch: number; title: string; body: string }[] = [];
  const notes: { staff: string; post: string; body: string }[] = [];
  let n = 0;
  const db: Runner[0] = {
    async rpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
      calls.push({ fn, args });
      switch (fn) {
        case 'instance_settings': return { economy: dividedWorld.settings.economy, systemEnabled: true, pool: { ...dividedWorld.settings.pool, sessions: { ...dividedWorld.settings.pool.sessions, perDay: 0 } } } as T;
        case 'claim_pool_round': return 'round-0001' as T;
        // The day has started, so the round has no picks to keep and writes none.
        case 'pool_day_started': return true as T;
        case 'sessions_day': return sessions as T;
        case 'claim_pool_run': return 'run-0001' as T;
        case 'pool_context':
          return { season: { startsAt: Date.parse('2026-10-01T00:00:00Z'), endsAt: Date.parse('2026-12-30T00:00:00Z') }, boss: null, predecessor: null,
            offices: { [FANGAME]: 'member', [ONTOPIC]: 'member', [QC]: 'member' }, characters: {}, boards: w.boards ?? { [GENERAL]: 'general', [CORNER]: 'fan-corner' } } as T;
        case 'pool_orphans': return [] as T;
        case 'pool_week': return { spent: 0, threads: 0, today: [] } as T;
        case 'kept_picks': return [] as T;
        case 'sessions_awake': return [] as T;
        case 'pool_waiting': return [] as T;
        case 'pool_chars_today': return 0 as T;
        case 'pool_record': return { moves: [], rules: [], order: null } as T;
        case 'staff_points_latest': return null as T;
        case 'staff_memory_latest': return null as T;
        case 'staff_diary': return [] as T;
        case 'staff_loose_ends': return [] as T;
        case 'staff_day_last': return null as T;
        case 'staff_career': return { led: [], offices: [] } as T;
        case 'staff_notes_recent': return ['An earlier thought.'] as T;
        case 'character_faces': return {} as T;
        case 'pitch_boards': return [{ slug: 'general', name: 'General Discussion' }, { slug: 'fan-corner', name: 'The Fan Corner' }] as T;
        case 'pitches_left': return 2 as T;
        case 'open_pitches': return open.map((p) => ({ ...p })) as T;
        case 'write_pitch_thread': {
          const i = open.findIndex((p) => p.id === args.pitch);
          if (w.taken === 'write') throw new DatabaseError('write_pitch_thread: that pitch is no longer open', '55000', 400, 'that pitch is no longer open');
          if (i < 0) throw new Error('that pitch is no longer open');
          if (w.writeAnswer) return w.writeAnswer as T;
          const open0 = open[i]!;
          open.splice(i, 1);
          const t = { id: `thread-${++n}`, act: `act-${n}`, pitch: Number(args.pitch), title: String(args.title), body: String(args.body) };
          threads.push(t);
          return { status: 'written', board: open0.board, thread: { id: t.id }, act: { id: t.act } } as T;
        }
        case 'pass_pitch': { if (w.taken === 'pass') throw new DatabaseError('pass_pitch: that pitch is no longer open', '55000', 400, 'that pitch is no longer open'); const i = open.findIndex((p) => p.id === args.pitch); if (i >= 0) open.splice(i, 1); return { status: 'passed' } as T; }
        case 'drop_pitch': { const i = open.findIndex((p) => p.id === args.pitch); if (i >= 0) open.splice(i, 1); return { status: 'dropped' } as T; }
        case 'write_staff_note': if (w.noteFails) throw new DatabaseError('write_staff_note: nope', '22023', 400, 'nope'); notes.push({ staff: String(args.staff_key), post: String(args.post), body: String(args.body) }); return 1 as T;
        default: throw new Error(`the fake database has no ${fn}`);
      }
    },
  };
  return { db, calls, open, threads, notes, of: (fn: string) => calls.filter((c) => c.fn === fn).map((c) => c.args), count: (fn: string) => calls.filter((c) => c.fn === fn).length };
}

type Chat = { duty: string; tier: string; staff: string; system: string; messages: { role: string; content: string }[]; schema: unknown; rules: unknown };
/** A fake model: `reply` answers a chat request, or is an Error to throw. */
function fakeModels(reply: (r: Chat) => unknown) {
  const chats: Chat[] = [];
  const models: Runner[1] = {
    async chat(r: any) {
      chats.push(r);
      const out = reply(r);
      if (out instanceof Error) throw out;
      return { value: out, usage: {}, provider: 'fake', model: 'fake', trims: [], retries: 0, costMicrodollars: 0 } as any;
    },
    async complete() { throw new Error('a pitch is never written on the old voice'); },
  };
  return { models, chats };
}

const writes = (r: Chat) => ({ decision: 'write', title: `Title by ${r.staff}`, words: `Words by ${r.staff}.`, reason: '' });
const run = async (d: ReturnType<typeof fakeDb>, m: ReturnType<typeof fakeModels>, instance = dividedWorld) => {
  const out = await runChatter(d.db, m.models, instance, SLOT);
  assert.equal(out.status, 'ok');
  return out as Extract<typeof out, { status: 'ok' }>;
};
const inSession = (staff: string): [string, string, string] => [staff, '17:00', '18:00'];

test('[holds] a round with no open pitch calls no model and writes no pitch', async () => {
  const d = fakeDb({ sessions: [inSession(FANGAME)] });
  const m = fakeModels(writes);
  await run(d, m);
  assert.equal(m.chats.length, 0);
  assert.equal(d.count('write_pitch_thread') + d.count('pass_pitch') + d.count('drop_pitch'), 0);
});

test('one open pitch whose persona is in session: the model writes, and write_pitch_thread gets the answer\'s title and words', async () => {
  const d = fakeDb({ pitches: [pitch(1)], sessions: [inSession(FANGAME)] });
  const m = fakeModels((r) => ({ decision: 'write', title: 'SMB3: overrated?', words: 'Hear me out.', reason: '' }));
  const out = await run(d, m);
  assert.equal(m.chats.length, 1);
  const call = d.of('write_pitch_thread');
  assert.equal(call.length, 1);
  assert.equal(call[0]!.pitch, 1);
  assert.equal(call[0]!.title, 'SMB3: overrated?');
  assert.equal(call[0]!.body, 'Hear me out.');
  assert.equal(out.pitches!.length, 1);
  const rec = out.pitches![0]!;
  assert.equal(rec.pitch, 1);
  assert.equal(rec.staff, FANGAME);
  assert.equal(rec.status, 'written');
  assert.equal(rec.post, d.threads[0]!.act, 'the first post');
  assert.equal(rec.board, 'fan-corner', 'the board the database wrote on');
});

test('the call is a chatter duty on the light tier, with the pitch schema and rule, for the pitch\'s persona', async () => {
  const d = fakeDb({ pitches: [pitch(1)], sessions: [inSession(FANGAME)] });
  const m = fakeModels(writes);
  await run(d, m);
  const c = m.chats[0]!;
  assert.equal(c.duty, 'chatter');
  assert.equal(c.tier, 'light');
  assert.equal(c.staff, FANGAME);
  assert.deepEqual(c.schema, pitchSchema());
  assert.ok(Object.keys(c.schema as object).length > 0, 'a schema');
  assert.equal(c.rules, PITCH_RULE);
});

test('the answer\'s note, if any, is left on the written post', async () => {
  const d = fakeDb({ pitches: [pitch(1)], sessions: [inSession(FANGAME)] });
  const m = fakeModels(() => ({ decision: 'write', title: 'T', words: 'W', reason: '', note: 'Watch for replies.' }));
  const out = await run(d, m);
  assert.deepEqual(d.notes, [{ staff: FANGAME, post: d.threads[0]!.act, body: 'Watch for replies.' }]);
  assert.equal(out.pitches![0]!.status, 'written');
});

test('the fallback is a board of the persona\'s beats that the round lists, or null where it has none', async () => {
  const withBeat = fakeDb({ pitches: [pitch(1)], sessions: [inSession(FANGAME)] });
  await run(withBeat, fakeModels(writes));
  assert.equal(withBeat.of('write_pitch_thread')[0]!.fallback, 'general', 'fangame\'s one beat');
  const none = fakeDb({ pitches: [pitch(1)], sessions: [inSession(FANGAME)], boards: { [CORNER]: 'fan-corner' } });
  await run(none, fakeModels(writes));
  assert.equal(none.of('write_pitch_thread')[0]!.fallback ?? null, null, 'none of its beats is a board here');
});

test('the model passes with a reason: pass_pitch gets it, the record is passed, and no thread is written', async () => {
  const d = fakeDb({ pitches: [pitch(1)], sessions: [inSession(FANGAME)] });
  const m = fakeModels(() => ({ decision: 'pass', title: '', words: '', reason: 'Not my thing.' }));
  const out = await run(d, m);
  assert.deepEqual(d.of('pass_pitch').map((a) => [a.pitch, a.reason]), [[1, 'Not my thing.']]);
  assert.equal(d.count('write_pitch_thread'), 0);
  assert.equal(out.pitches![0]!.status, 'passed');
});

test('the persona\'s session opens later today: the pitch is waiting, with no model call and no write', async () => {
  const d = fakeDb({ pitches: [pitch(1)], sessions: [[FANGAME, '19:00', '20:00']] });
  const m = fakeModels(writes);
  const out = await run(d, m);
  assert.equal(m.chats.length, 0);
  assert.equal(d.count('write_pitch_thread') + d.count('pass_pitch') + d.count('drop_pitch'), 0);
  assert.equal(out.pitches![0]!.status, 'waiting');
  assert.equal(out.pitches![0]!.pitch, 1);
  assert.equal(d.open.length, 1, 'still open for a later round');
});

test('a persona on the old voice: the pitch is dropped, with no model call', async () => {
  const oldVoice = { ...dividedWorld, system: { ...dividedWorld.system, roster: dividedWorld.system.roster.map((p) => (p.key === ONTOPIC ? { ...p, voice: 'oldVoice' as const } : p)) } };
  const d = fakeDb({ pitches: [pitch(1, { staff: ONTOPIC })], sessions: [inSession(ONTOPIC)] });
  const m = fakeModels(writes);
  const out = await run(d, m, oldVoice as typeof dividedWorld);
  assert.deepEqual(d.of('drop_pitch').map((a) => [a.pitch, a.why]), [[1, 'its voice cannot write a title']]);
  assert.equal(m.chats.length, 0);
  assert.equal(out.pitches![0]!.status, 'dropped');
});

test('a persona that is not in the roster: the pitch is dropped, with no model call', async () => {
  const d = fakeDb({ pitches: [pitch(1, { staff: 'nobody-here' })], sessions: [inSession('nobody-here')] });
  const m = fakeModels(writes);
  const out = await run(d, m);
  assert.deepEqual(d.of('drop_pitch').map((a) => [a.pitch, a.why]), [[1, 'the persona is not in the roster']]);
  assert.equal(m.chats.length, 0);
  assert.equal(out.pitches![0]!.status, 'dropped');
});

test('the model\'s answer is not repairable: the record is rejected, and the pitch is neither written nor passed', async () => {
  const d = fakeDb({ pitches: [pitch(1)], sessions: [inSession(FANGAME)] });
  const m = fakeModels(() => ({ decision: 'maybe', title: 'T', words: 'W', reason: '' }));
  const out = await run(d, m);
  assert.equal(out.pitches![0]!.status, 'rejected');
  assert.equal(d.count('write_pitch_thread') + d.count('pass_pitch') + d.count('drop_pitch'), 0);
  assert.equal(d.open.length, 1, 'open for a later round');
});

test('the call fails: the record is failed, and the pitch stays open', async () => {
  const d = fakeDb({ pitches: [pitch(1)], sessions: [inSession(FANGAME)] });
  const m = fakeModels(() => new Error('the model is down'));
  const out = await run(d, m);
  assert.equal(out.pitches![0]!.status, 'failed');
  assert.equal(d.count('write_pitch_thread') + d.count('pass_pitch') + d.count('drop_pitch'), 0);
  assert.equal(d.open.length, 1);
});

test('the database drops the pitch when no board would take it: the record is dropped with the database\'s why', async () => {
  const d = fakeDb({ pitches: [pitch(1)], sessions: [inSession(FANGAME)], writeAnswer: { status: 'dropped', why: 'no board would take the thread' } });
  const out = await run(d, fakeModels(writes));
  assert.equal(out.pitches![0]!.status, 'dropped');
  assert.equal(out.pitches![0]!.why, 'no board would take the thread');
  assert.equal(d.notes.length, 0);
});

test('the prompt holds the pitch\'s subject, its source text and its board\'s name', async () => {
  const d = fakeDb({ pitches: [pitch(1, { subject: 'Why did the sequel flop?', board: 'fan-corner', source_kind: 'feed', source_text: 'A studio shuts down after its sequel flops' })], sessions: [inSession(FANGAME)] });
  const m = fakeModels(writes);
  await run(d, m);
  const sent = `${m.chats[0]!.system}\n${m.chats[0]!.messages.map((x) => x.content).join('\n')}`;
  assert.ok(sent.includes('Why did the sequel flop?'), 'the subject');
  assert.ok(sent.includes('A studio shuts down after its sequel flops'), 'the source text');
  assert.ok(sent.includes('The Fan Corner'), 'the board\'s name as pitch_boards lists it');
  assert.ok(!sent.includes('fan-corner'), 'not its slug');
});

test('a board pitch_boards does not list is named by its slug', async () => {
  const d = fakeDb({ pitches: [pitch(1, { board: 'unlisted-board' })], sessions: [inSession(FANGAME)] });
  const m = fakeModels(writes);
  await run(d, m);
  assert.ok(`${m.chats[0]!.system}\n${m.chats[0]!.messages[0]!.content}`.includes('unlisted-board'));
});

test('pitch_boards is read once in a round with open pitches', async () => {
  const d = fakeDb({ pitches: [pitch(1), pitch(2, { staff: ONTOPIC })], sessions: [inSession(FANGAME), inSession(ONTOPIC)] });
  await run(d, fakeModels(writes));
  assert.equal(d.count('pitch_boards'), 1);
});

test('a blank board with a fallback is named by the fallback\'s board', async () => {
  const d = fakeDb({ pitches: [pitch(1, { board: '' })], sessions: [inSession(FANGAME)] });
  const m = fakeModels(writes);
  const out = await run(d, m);
  assert.equal(m.chats.length, 1);
  assert.ok(`${m.chats[0]!.system}\n${m.chats[0]!.messages[0]!.content}`.includes('General Discussion'), 'fangame\'s beat board, by name');
  assert.equal(d.of('write_pitch_thread')[0]!.fallback, 'general');
  assert.equal(out.pitches![0]!.status, 'written');
});

test('a blank board with no fallback is dropped, with no call', async () => {
  const d = fakeDb({ pitches: [pitch(1, { board: '' })], sessions: [inSession(FANGAME)], boards: { [CORNER]: 'fan-corner' } });
  const m = fakeModels(writes);
  const out = await run(d, m);
  assert.equal(m.chats.length, 0);
  assert.deepEqual(d.of('drop_pitch').map((a) => [a.pitch, a.why]), [[1, 'no board would take the thread']]);
  assert.equal(out.pitches![0]!.status, 'dropped');
});

test('write_pitch_thread refusing with 55000 (another round took the pitch) records already', async () => {
  const d = fakeDb({ pitches: [pitch(1)], sessions: [inSession(FANGAME)], taken: 'write' });
  const out = await run(d, fakeModels(writes));
  assert.equal(out.pitches![0]!.status, 'already');
  assert.equal(d.notes.length, 0);
});

test('pass_pitch refusing with 55000 records already', async () => {
  const d = fakeDb({ pitches: [pitch(1)], sessions: [inSession(FANGAME)], taken: 'pass' });
  const out = await run(d, fakeModels(() => ({ decision: 'pass', title: '', words: '', reason: 'No.' })));
  assert.equal(out.pitches![0]!.status, 'already');
});

test('a failing write_staff_note loses the note only: the pitch is written, with its post', async () => {
  const d = fakeDb({ pitches: [pitch(1)], sessions: [inSession(FANGAME)], noteFails: true });
  const out = await run(d, fakeModels(() => ({ decision: 'write', title: 'T', words: 'W', reason: '', note: 'A note.' })));
  assert.equal(out.pitches![0]!.status, 'written');
  assert.equal(out.pitches![0]!.post, d.threads[0]!.act);
});

test('a persona whose sessions today have all ended: the pitch is waiting, with no call', async () => {
  const d = fakeDb({ pitches: [pitch(1)], sessions: [[FANGAME, '08:00', '09:00']] });
  const m = fakeModels(writes);
  const out = await run(d, m);
  assert.equal(m.chats.length, 0);
  assert.equal(out.pitches![0]!.status, 'waiting');
  assert.equal(d.open.length, 1);
});

test('a persona with no session today: the pitch is waiting, with no call', async () => {
  const d = fakeDb({ pitches: [pitch(1)], sessions: [inSession(ONTOPIC)] });
  const m = fakeModels(writes);
  const out = await run(d, m);
  assert.equal(m.chats.length, 0);
  assert.equal(out.pitches![0]!.status, 'waiting');
});

test('two open pitches, both personas in session: two calls, the oldest pitch first', async () => {
  const d = fakeDb({ pitches: [pitch(1, { staff: ONTOPIC }), pitch(2, { staff: FANGAME })], sessions: [inSession(FANGAME), inSession(ONTOPIC)] });
  const m = fakeModels(writes);
  const out = await run(d, m);
  assert.deepEqual(m.chats.map((c) => c.staff), [ONTOPIC, FANGAME]);
  assert.deepEqual(d.of('write_pitch_thread').map((a) => a.pitch), [1, 2]);
  assert.deepEqual(out.pitches!.map((p) => [p.pitch, p.status]), [[1, 'written'], [2, 'written']]);
});

test('a round with no picks to write still writes the pitches, and the pitch takes nothing from the day', async () => {
  const quiet = fakeDb({ sessions: [inSession(FANGAME)] });
  const base = await run(quiet, fakeModels(writes));
  const d = fakeDb({ pitches: [pitch(1)], sessions: [inSession(FANGAME)] });
  const out = await run(d, fakeModels(writes));
  assert.equal(out.picks.length, 0, 'no picks');
  assert.equal(out.pitches![0]!.status, 'written');
  assert.equal(d.count('write_pitch_thread'), 1);
  assert.equal(out.allowance, base.allowance, 'the day\'s allowance is the same');
  assert.equal(d.count('record_pool_spend'), 0, 'no spend row: not the weekly pool, not the day\'s slots');
  assert.equal(d.count('record_turn_attempt'), 0, 'not a turn');
  assert.deepEqual(out.kept, []);
});
