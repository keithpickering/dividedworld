// The thread-writing run adds the line (docs/plans/2026-12-21-pitch-source-links-plan.md, Task 5; boundary supabase/functions/chatter/core.ts,
// engine/system/chatter.ts, instances/divided-world/index.ts, supabase/functions/_shared/rpc.ts): a round run through `runChatter` with a fake
// database and a fake model, as supabase/functions/chatter/pool-pitch.acceptance.test.ts runs one, on a copy of Divided World's instance
// whose `system.pitchSourceLine` is 'Source: {url}'. What is asserted is the body `write_pitch_thread` is given and what the model is shown.
// Nothing in the repository is mocked.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runChatter } from './core.ts';
import { CHATTER_WORDS_MOST } from '../../../engine/system/chatter.ts';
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
type Pitch = { id: number; meeting: number; staff: string; board: string; subject: string; interest: string; source_kind: string | null; source_text: string | null; source_url?: string | null; at: string };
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
  /** Settings rows that override the instance's (instance_settings answers them beside the economy). */
  settings?: Record<string, unknown>;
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
        case 'instance_settings': return { economy: dividedWorld.settings.economy, systemEnabled: true, ...(w.settings ?? {}), pool: { ...dividedWorld.settings.pool, sessions: { ...dividedWorld.settings.pool.sessions, perDay: 0 } } } as T;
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

const URL1 = 'https://a.example/1';
const LINE = `Source: ${URL1}`;
const withLine = (line: string | undefined) => {
  const { pitchSourceLine: _was, ...system } = dividedWorld.system as typeof dividedWorld.system & { pitchSourceLine?: string };
  return { ...dividedWorld, system: { ...system, ...(line === undefined ? {} : { pitchSourceLine: line }) } } as typeof dividedWorld;
};
/** Divided World with the template this task is run against; and the same with none, whatever the instance gives today. */
const WITH = withLine('Source: {url}');
const WITHOUT = withLine(undefined);

const writes = (r: Chat) => ({ decision: 'write', title: `Title by ${r.staff}`, words: `Words by ${r.staff}.`, reason: '' });
const run = async (d: ReturnType<typeof fakeDb>, m: ReturnType<typeof fakeModels>, instance = WITH) => {
  const out = await runChatter(d.db, m.models, instance, SLOT);
  assert.equal(out.status, 'ok');
  return out as Extract<typeof out, { status: 'ok' }>;
};
const inSession = (staff: string): [string, string, string] => [staff, '17:00', '18:00'];
const bodyOf = (d: ReturnType<typeof fakeDb>, pitch = 1) => {
  const call = d.of('write_pitch_thread').find((a) => a.pitch === pitch);
  assert.ok(call, `write_pitch_thread was called for pitch ${pitch}`);
  return call.body as string;
};
const feed = (id: number, o: Partial<Pitch> = {}) => pitch(id, { source_kind: 'feed', source_text: 'A studio shuts down', source_url: URL1, ...o });
const W = 'Hear me out. This one matters.';
const saying = (words: string) => fakeModels(() => ({ decision: 'write', title: 'A title', words, reason: '' }));

test('an open pitch from a feed with a link, answered write with words W: the thread is written with W, a blank line, then the source line', async () => {
  const d = fakeDb({ pitches: [feed(1)], sessions: [inSession(FANGAME)] });
  const out = await run(d, saying(W));
  assert.equal(bodyOf(d), `${W}\n\n${LINE}`);
  assert.equal(d.of('write_pitch_thread').length, 1);
  assert.equal(d.of('write_pitch_thread')[0]!.title, 'A title');
  assert.equal(out.pitches![0]!.status, 'written');
});

test('the words the model gave are kept whole above the line, trimmed as today', async () => {
  const words = '  Two sentences. The second one is here too.\n\nAnd a paragraph.  ';
  const d = fakeDb({ pitches: [feed(1)], sessions: [inSession(FANGAME)] });
  await run(d, saying(words));
  assert.equal(bodyOf(d), `${words.trim()}\n\n${LINE}`);
});

test('each open pitch gets its own link: two pitches in a round, two lines', async () => {
  const d = fakeDb({ pitches: [feed(1, { source_url: 'https://a.example/one' }), feed(2, { staff: ONTOPIC, source_url: 'https://b.example/two' })], sessions: [inSession(FANGAME), inSession(ONTOPIC)] });
  await run(d, fakeModels(writes));
  assert.equal(bodyOf(d, 1), `Words by ${FANGAME}.\n\nSource: https://a.example/one`);
  assert.equal(bodyOf(d, 2), `Words by ${ONTOPIC}.\n\nSource: https://b.example/two`);
});

test('the template is the instance\'s: another template makes another line', async () => {
  const d = fakeDb({ pitches: [feed(1)], sessions: [inSession(FANGAME)] });
  await run(d, saying(W), withLine('Read the headline at {url} (outside the game)'));
  assert.equal(bodyOf(d), `${W}\n\nRead the headline at ${URL1} (outside the game)`);
});

test('[holds] on an instance with no pitchSourceLine, the body is W', async () => {
  const d = fakeDb({ pitches: [feed(1)], sessions: [inSession(FANGAME)] });
  await run(d, saying(W), WITHOUT);
  assert.equal(bodyOf(d), W);
});

test('[holds] a pitch with source_url null, or a day\'s pitch, or a row with no source_url at all, has the body W', async () => {
  const d = fakeDb({
    pitches: [feed(1, { source_url: null }), pitch(2, { staff: ONTOPIC, source_kind: 'day', source_text: '1985: SMB.', source_url: URL1 }), (() => { const p = feed(3, { staff: QC }); delete p.source_url; return p; })(), pitch(4, { staff: FANGAME })],
    sessions: [inSession(FANGAME), inSession(ONTOPIC), inSession(QC)],
  });
  const out = await run(d, saying(W));
  for (const id of [1, 2, 3, 4]) assert.equal(bodyOf(d, id), W, `pitch ${id}`);
  assert.deepEqual(out.pitches!.map((p) => p.status), ['written', 'written', 'written', 'written']);
});

test('a pitch whose source_url is no link gets the body W, and a good one beside it still gets its line', async () => {
  const bad = ['javascript:alert(1)', 'https://a.example/a b', 'https://a.example/[b]', 'https://a.example/a.', 'ftp://a.example/1', '', 'https://a.example/' + 'x'.repeat(400)];
  const d = fakeDb({
    pitches: [feed(1), ...bad.map((u, i) => feed(i + 2, { source_url: u, staff: i % 2 ? ONTOPIC : FANGAME }))],
    sessions: [inSession(FANGAME), inSession(ONTOPIC)],
  });
  const out = await run(d, saying(W));
  assert.equal(bodyOf(d, 1), `${W}\n\n${LINE}`, 'the good link got its line');
  for (let i = 0; i < bad.length; i++) assert.equal(bodyOf(d, i + 2), W, JSON.stringify(bad[i]));
  assert.ok(out.pitches!.every((p) => p.status === 'written'), 'a bad link costs no pitch');
});

test('words longer than the room left are cut at a sentence so that the body, line included, is at most the most, and the line is whole', async () => {
  const most = Math.min(dividedWorld.settings.postMaxLength, CHATTER_WORDS_MOST);
  const sentence = (i: number) => `Sentence ${String(i).padStart(4, '0')} says its piece, plainly.`;
  const long = Array.from({ length: 150 }, (_, i) => sentence(i)).join(' ');
  assert.ok(long.length > most);
  const d = fakeDb({ pitches: [feed(1)], sessions: [inSession(FANGAME)] });
  const out = await run(d, saying(long));
  const body = bodyOf(d);
  assert.ok(body.endsWith(`\n\n${LINE}`), 'the line is whole and last');
  assert.ok(body.length <= most, `${body.length} characters, at most ${most}`);
  const words = body.slice(0, body.length - LINE.length - 2);
  assert.ok(long.startsWith(words) && words.endsWith('plainly.'), 'the words are the answer\'s, cut at a sentence');
  assert.ok(words.length > most - LINE.length - 2 - 60, `the words used the room: ${words.length}`);
  assert.equal(out.pitches![0]!.status, 'written');
});

test('words that fill the room exactly are kept, and the body is exactly the most', async () => {
  const most = Math.min(dividedWorld.settings.postMaxLength, CHATTER_WORDS_MOST);
  const room = most - (LINE.length + 2);
  const exact = 'A' + 'a'.repeat(room - 2) + '.';
  assert.equal(exact.length, room);
  const d = fakeDb({ pitches: [feed(1)], sessions: [inSession(FANGAME)] });
  await run(d, saying(exact));
  assert.equal(bodyOf(d), `${exact}\n\n${LINE}`);
  assert.equal(bodyOf(d).length, most);
});

test('the room is the setting\'s when it is under the most: postMaxLength 500 gives a body of at most 500, line whole', async () => {
  const sentence = (i: number) => `Sentence ${String(i).padStart(4, '0')} says its piece, plainly.`;
  const long = Array.from({ length: 40 }, (_, i) => sentence(i)).join(' ');
  const d = fakeDb({ pitches: [feed(1)], sessions: [inSession(FANGAME)], settings: { postMaxLength: 500 } });
  await run(d, saying(long));
  const body = bodyOf(d);
  assert.ok(body.endsWith(`\n\n${LINE}`));
  assert.ok(body.length <= 500 && body.length > 500 - 60, `${body.length}`);
});

test('a long link keeps its whole line: the words are cut for it', async () => {
  const link = 'https://a.example/' + 'x'.repeat(382);
  const most = Math.min(dividedWorld.settings.postMaxLength, CHATTER_WORDS_MOST);
  const sentence = (i: number) => `Sentence ${String(i).padStart(4, '0')} says its piece, plainly.`;
  const long = Array.from({ length: 150 }, (_, i) => sentence(i)).join(' ');
  const d = fakeDb({ pitches: [feed(1, { source_url: link })], sessions: [inSession(FANGAME)] });
  await run(d, saying(long));
  const body = bodyOf(d);
  assert.ok(body.endsWith(`\n\nSource: ${link}`) && body.length <= most, `${body.length}`);
});

test('[holds] a pass writes no thread and no line', async () => {
  const d = fakeDb({ pitches: [feed(1)], sessions: [inSession(FANGAME)] });
  const out = await run(d, fakeModels(() => ({ decision: 'pass', title: '', words: '', reason: 'Not my thing.' })));
  assert.equal(d.count('write_pitch_thread'), 0);
  assert.deepEqual(d.of('pass_pitch').map((a) => [a.pitch, a.reason]), [[1, 'Not my thing.']]);
  assert.equal(out.pitches![0]!.status, 'passed');
});

test('the model is told the board adds the link, and is shown none of it', async () => {
  const secret = 'https://zz-link-host.test/unique-path-7?q=headline-token';
  const d = fakeDb({ pitches: [feed(1, { source_url: secret })], sessions: [inSession(FANGAME)] });
  const m = saying(W);
  await run(d, m);
  assert.equal(m.chats.length, 1);
  const system = m.chats[0]!.system;
  const sent = `${system}\n${m.chats[0]!.messages.map((x) => x.content).join('\n')}`;
  assert.ok(system.includes('The board adds the headline\'s link under your post, on a line of its own. Do not write a link or a source line yourself.'), 'told about the link');
  for (const part of [secret, 'zz-link-host', 'unique-path-7', 'headline-token']) assert.ok(!sent.includes(part), part);
  assert.ok(sent.includes('A studio shuts down'), 'the headline is still quoted');
  assert.equal(bodyOf(d), `${W}\n\nSource: ${secret}`);
});

test('[holds] a pitch with no link is not told of one', async () => {
  const d = fakeDb({ pitches: [feed(1, { source_url: null })], sessions: [inSession(FANGAME)] });
  const m = saying(W);
  await run(d, m);
  assert.ok(!m.chats[0]!.system.includes('The board adds the headline'));
});

test('[holds] the rest of the call is as it was: the title, the pitch\'s number and the fallback are as they were, with a line or none', async () => {
  for (const instance of [WITH, WITHOUT]) {
    const d = fakeDb({ pitches: [feed(1)], sessions: [inSession(FANGAME)] });
    await run(d, saying(W), instance);
    const call = d.of('write_pitch_thread')[0]!;
    assert.deepEqual(Object.keys(call).sort(), ['body', 'fallback', 'pitch', 'title']);
    assert.equal(call.pitch, 1);
    assert.equal(call.title, 'A title');
    assert.equal(call.fallback, 'general');
  }
});
