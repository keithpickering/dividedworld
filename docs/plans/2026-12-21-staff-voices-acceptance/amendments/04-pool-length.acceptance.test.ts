// The pool's calls carry the size (docs/plans/2026-12-21-staff-voices-plan.md, Task 2): a round run through `runChatter`, or a turn through `runSummons`, with a fake database and fake models, on a copy of Divided World's instance whose FanGaME has a
// `length`. What the model is told of its size and the room, and what is written when its answer runs long: a turn and a pick that replies are cut to the persona's own bound; a pick that starts a thread and a pitch
// are opening posts and are written whole. Nothing in the repository is mocked.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runChatter } from './core.ts';
import { runSummons } from '../summons/core.ts';
import { DatabaseError } from '../_shared/rpc.ts';
import { instance as dividedWorld } from '../../../instances/divided-world/index.ts';

const SLOT = '2026-11-04T17:37:00.000Z';
const DAY = '2026-11-04';
const at = (hhmm: string) => `${DAY}T${hhmm}:00.000Z`;
const FANGAME = 'fangame';
const ONTOPIC = 'ontopic';
const GENERAL = '11111111-1111-4111-8111-111111111111';
const T1 = '33333333-3333-4333-8333-333333333331';
const R1 = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1';
const REPLY_LENGTH = 137;
const she = { subject: 'she', object: 'her', determiner: 'her', possessive: 'hers', reflexive: 'herself', plural: false };

type Runner = Parameters<typeof runChatter>;
/** `start` is a plain thread start on a board of the persona's beats; `spin` a thread spun off the Act it quotes. */
type Mode = 'turn' | 'reply' | 'start' | 'spin' | 'pitch';

/** The instance as a copy whose FanGaME has the given length, or none: his own, where the instance gives him one, is taken off first. */
const withLength = (length: { usual: string; most: number } | undefined, voice?: 'oldVoice'): typeof dividedWorld => ({
  ...dividedWorld,
  system: { ...dividedWorld.system, roster: dividedWorld.system.roster.map((p) => {
    if (p.key !== FANGAME) return p;
    const { length: _own, ...rest } = p;
    return { ...rest, ...(length ? { length } : {}), ...(voice ? { voice } : {}) } as typeof p;
  }) },
});
const SIZE = { usual: 'a line or two', most: 300 };
const sized = withLength(SIZE);

function fakeDb(mode: Mode) {
  const calls: { fn: string; args: Record<string, any> }[] = [];
  const answered = new Set<string>();
  let pitchOpen = mode === 'pitch';
  let n = 0;
  const pick = mode === 'reply' || mode === 'spin'
    ? { staff: FANGAME, pick: { staff: FANGAME, office: 'member', trigger: 'named', thread: T1, quoting: R1, act: R1, subject: null, startThread: mode === 'spin', cardSlot: false, mustSpin: false } }
    : mode === 'start'
      ? { staff: FANGAME, pick: { staff: FANGAME, office: 'member', trigger: 'named', thread: null, quoting: null, act: null, subject: null, startThread: true, cardSlot: false, mustSpin: false } }
      : null;
  const db: Runner[0] = {
    async rpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
      calls.push({ fn, args });
      switch (fn) {
        case 'instance_settings': return { economy: dividedWorld.settings.economy, systemEnabled: true, pool: { ...dividedWorld.settings.pool, sessions: { ...dividedWorld.settings.pool.sessions, perDay: 0 } } } as T;
        case 'claim_pool_round': return 'round-0001' as T;
        case 'claim_pool_run': return 'run-0001' as T;
        case 'pool_day_started': return true as T;
        case 'sessions_day': return [{ staff: FANGAME, session: 1, startsAt: at('17:30'), endsAt: at('18:15') }] as T;
        case 'sessions_awake': return [{ staff: FANGAME, session: 1, spent: 0, spentByThread: {}, startsAt: at('17:30'), endsAt: at('18:15') }] as T;
        case 'kept_picks': return (pick && args.on_day === DAY ? [pick] : []) as T;
        case 'pool_orphans': return [] as T;
        case 'open_pitches': return (pitchOpen ? [{ id: 1, meeting: 1, staff: FANGAME, board: 'general', subject: 'Is SMB3 overrated?', interest: 'platformers', source_kind: null, source_text: null, at: '2026-11-03T09:00:00.000Z' }] : []) as T;
        case 'pitch_boards': return [{ slug: 'general', name: 'General Discussion' }] as T;
        case 'pitches_left': return 2 as T;
        case 'turn_chars_since': return 0 as T;
        case 'pool_week': return { spent: 0, threads: 0, today: [] } as T;
        case 'pool_signals': return { named: [], quoted: [], legacy: [], reversals: [], handovers: [], hot: [], tallies: [] } as T;
        case 'pool_waiting': return (mode === 'turn' && !answered.has(R1) ? [{ staff: FANGAME, thread: T1, heat: 0, replies: [{ act: R1, author: 'char-1', at: at('16:00') }] }] : []) as T;
        case 'pool_context':
          return { season: { startsAt: Date.parse('2026-10-01T00:00:00Z'), endsAt: Date.parse('2026-12-30T00:00:00Z') }, boss: null, predecessor: null, offices: { [FANGAME]: 'member', [ONTOPIC]: 'member' }, characters: {}, boards: { [GENERAL]: 'general' } } as T;
        case 'pool_record': return { moves: [], rules: [], order: null } as T;
        case 'staff_points_latest': case 'staff_memory_latest': case 'staff_day_last': case 'staff_memory_at': return null as T;
        case 'staff_diary': case 'staff_loose_ends': return [] as T;
        case 'staff_notes_recent': return ['An earlier thought.'] as T;
        case 'staff_career': return { led: [], offices: [] } as T;
        case 'character_faces': return {} as T;
        case 'on_system_board': return [] as T;
        case 'post_effects_up': return 0 as T;
        case 'record_turn_attempt': return 1 as T;
        case 'record_staff_call': return { recorded: true } as T;
        case 'record_pool_spend': return null as T;
        case 'write_staff_note': return 1 as T;
        case 'pool_thread': return { title: 'Thread', posts: [] } as T;
        case 'pool_read':
          return { title: 'A thread', self: `self-${FANGAME}`, posts: [
            { act: 'opener', seq: 1, at: at('09:00'), author: 'ann', name: 'Ann', pronouns: she, body: 'Hello there.', replyTo: null, quotes: [] },
            { act: `own-${T1}`, seq: 2, at: at('10:00'), author: `self-${FANGAME}`, name: FANGAME, pronouns: null, body: 'My earlier words.', replyTo: null, quotes: [] },
            { act: R1, seq: 3, at: at('16:00'), author: 'char-1', name: 'Player char-1', pronouns: null, body: 'x'.repeat(REPLY_LENGTH), replyTo: `own-${T1}`, quotes: [] },
          ] } as T;
        case 'write_staff_turn': {
          for (const a of args['answers'] as string[]) answered.add(a);
          return { turn: 1, post: { id: `turn-post-${++n}` } } as T;
        }
        case 'write_staff_act': return { id: `act-${++n}` } as T;
        case 'write_staff_spin': return { act: { id: `act-${++n}` } } as T;
        case 'write_staff_thread': return { act: { id: `act-${++n}` } } as T;
        case 'write_pitch_thread': pitchOpen = false; return { status: 'written', board: 'general', thread: { id: 'thread-1' }, act: { id: `act-${++n}` } } as T;
        default: throw new DatabaseError(`the fake database has no ${fn}`, '42883', 500);
      }
    },
  };
  return { db, calls, of: (fn: string) => calls.filter((c) => c.fn === fn).map((c) => c.args) };
}

type Chat = { staff: string; system: string; messages: { role: string; content: string }[]; schema: unknown };
/** A fake chat model: every answer is `answer`, with the title a thread start and a pitch ask for. */
function fakeModels(words: string) {
  const chats: Chat[] = [];
  const completions: { prompt: string }[] = [];
  const models: Runner[1] = {
    async chat(r: any) {
      chats.push(r);
      const props = Object.keys((r.schema as { properties: Record<string, unknown> }).properties);
      const value = props.includes('decision') ? { decision: 'write', title: 'A title', words, reason: '' } : props.includes('title') ? { words, title: 'A title' } : { words };
      return { value, usage: {}, provider: 'fake', model: 'fake', trims: [], retries: 0, costMicrodollars: 0 } as any;
    },
    async complete(r: any) {
      completions.push(r);
      return { value: words, usage: {}, provider: 'fake', model: 'fake', trims: [], retries: 0, costMicrodollars: 0 } as any;
    },
  };
  return { models, chats, completions };
}

const SENTENCE = 'Aaaa bbbb cccc. ';
const nine = SENTENCE.repeat(Math.ceil(900 / SENTENCE.length)).slice(0, 900).trim();
const ROOM = `The newest post you are answering is ${REPLY_LENGTH} characters long. A short post gets a short answer.`;
const USUAL_REPLY = 'You usually write a line or two, and a reply of yours is never more than 300 characters.';
const USUAL_OPENING = 'You usually write a line or two; an opening post may run longer';

/** A turn is the summons run's; a pick and a pitch are the round's. */
const runOf = (mode: Mode) => (mode === 'turn' ? runSummons : runChatter);

async function round(mode: Mode, instance: typeof dividedWorld, words = nine) {
  const d = fakeDb(mode);
  const m = fakeModels(words);
  const out = await runOf(mode)(d.db, m.models, instance, SLOT, () => Date.parse(SLOT));
  assert.equal(out.status, 'ok', JSON.stringify(out));
  const mine = m.chats.filter((c) => c.staff === FANGAME);
  assert.equal(mine.length, 1, 'one call to FanGaME');
  return { d, m, out: out as Extract<Awaited<ReturnType<typeof runChatter>>, { status: 'ok' }>, system: mine[0]!.system };
}

/** The post a reply (a turn or a pick) wrote: the body `write_staff_turn` or `write_staff_act` was handed. */
const wroteReply = (d: ReturnType<typeof fakeDb>, mode: 'turn' | 'reply'): string => {
  const calls = mode === 'turn' ? d.of('write_staff_turn') : d.of('write_staff_act');
  assert.equal(calls.length, 1);
  return String(mode === 'turn' ? calls[0]!.body : calls[0]!.payload.body);
};

for (const mode of ['turn', 'reply'] as const) {
  const what = mode === 'turn' ? 'a turn' : 'a pick that replies';

  test(`${what}: the system prompt holds the persona's size and the room's line for the post it answers`, async () => {
    const { system } = await round(mode, sized);
    assert.ok(system.includes(USUAL_REPLY), system);
    assert.ok(system.includes(ROOM), `the room: a post of ${REPLY_LENGTH} characters`);
    assert.ok(!system.includes(USUAL_OPENING));
  });

  test(`${what}: an answer of 900 characters is written with a body of at most 300 that ends at a sentence`, async () => {
    const { d } = await round(mode, sized);
    const body = wroteReply(d, mode);
    assert.ok(body.length <= 300, String(body.length));
    assert.ok(body.length >= 60, 'at the last sentence that fits, not a stub');
    assert.ok(body.endsWith('.'));
    assert.ok(nine.startsWith(body));
  });

  test(`[holds] ${what} by a persona with no length is written whole`, async () => {
    const { d, system } = await round(mode, withLength(undefined));
    assert.equal(wroteReply(d, mode), nine);
    assert.ok(!system.includes('You usually write'));
  });

  test(`[holds] ${what} by a persona on the old voice, with no length, is written whole from the completion`, async () => {
    const d = fakeDb(mode);
    const m = fakeModels(nine);
    const out = await runOf(mode)(d.db, m.models, withLength(undefined, 'oldVoice'), SLOT, () => Date.parse(SLOT));
    assert.equal(out.status, 'ok');
    assert.equal(m.chats.length, 0);
    assert.equal(m.completions.length, 1);
    assert.equal(wroteReply(d, mode), nine);
  });
}

for (const mode of ['start', 'spin'] as const) {
  const what = mode === 'start' ? 'a pick that starts a thread on a board' : 'a pick that spins a thread off a post';
  const write = mode === 'start' ? 'write_staff_thread' : 'write_staff_spin';

  test(`${what}: the prompt holds the persona's size as an opening post's, and an answer of 900 characters is written whole`, async () => {
    const { d, system } = await round(mode, sized);
    assert.ok(system.includes(USUAL_OPENING), system);
    assert.ok(!system.includes('never more than 300 characters'));
    assert.ok(!system.includes('The newest post you are answering'), 'an opening post is told nothing of the room');
    const wrote = d.of(write);
    assert.equal(wrote.length, 1);
    assert.equal(wrote[0]!.body, nine);
    assert.equal(d.of('write_staff_act').length, 0);
  });

  test(`[holds] ${what}, by a persona with no length, is written whole`, async () => {
    const { d, system } = await round(mode, withLength(undefined));
    assert.equal(d.of(write)[0]!.body, nine);
    assert.ok(!system.includes('You usually write'));
  });
}

test('a pitch: the prompt holds the persona\'s size as an opening post\'s, and an answer of 900 characters is written whole', async () => {
  const { d, system, out } = await round('pitch', sized);
  assert.ok(system.includes(USUAL_OPENING), system);
  assert.ok(!system.includes('never more than 300 characters'));
  const wrote = d.of('write_pitch_thread');
  assert.equal(wrote.length, 1);
  assert.equal(wrote[0]!.body, nine);
  assert.equal(out.pitches![0]!.status, 'written');
});

test('[holds] a pitch by a persona with no length is written whole', async () => {
  const { d, system } = await round('pitch', withLength(undefined));
  assert.equal(d.of('write_pitch_thread')[0]!.body, nine);
  assert.ok(!system.includes('You usually write'));
});
