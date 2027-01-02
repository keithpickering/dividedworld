/** Acceptance for Task 7 of docs/plans/2027-01-02-staff-drawings-plan.md: the pool's posts and pitches draw. The database, the models and the storage are fakes. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runChatter } from './core.ts';
import type { Studio } from '../_shared/drawing.ts';
import { DatabaseError } from '../_shared/rpc.ts';
import { instance as dividedWorld } from '../../../instances/divided-world/index.ts';

const SLOT = '2026-11-04T17:37:00.000Z';
const NOW = Date.parse(SLOT);
const STAFF = 'fangame';
const GENERAL = '11111111-1111-4111-8111-111111111111';
const THREAD = '33333333-3333-4333-8333-333333333331';
const ACT = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1';
const DRAWS = 'wax crayon maps of sewers';
const WORDS = 'Behold my handiwork.';
const ASK = { shows: 'A hill with a pipe.', caption: 'Level one' };
const SEEN = 'A red square on blue.';
const DRAWING = 'bg #00f\nput mine 5 5 4\nput ball 20 20 4';
const TAIL = `[img=${SEEN}]drawing:new-1.png[/img]\nLevel one\n[size=1]Ball by Bo[/size]`;
const BODY = `${WORDS}\n\n${TAIL}`;
const LINE = 'Source: http://news.example/story';
const ready = { name: 'ball', colors: { a: '#ff0000' }, rows: ['a'], about: 'a red ball', credit: 'Ball by Bo' };
const mine = { name: 'mine', colors: { a: '#00ff00' }, rows: ['a'] };

interface Options {
  settings?: Record<string, unknown> | null;
  persona?: Record<string, unknown>;
  room?: boolean;
  claim?: string | null;
  postFails?: boolean;
  postDrawingFails?: boolean;
  /** Milliseconds of the run already used when it is asked, and left after the answer. */
  used?: number;
  usedAfter?: number;
  /** What the chat call answers. */
  answer?: Record<string, unknown>;
  seen?: string;
  studio?: boolean;
  postMaxLength?: number;
  /** The kind of post: a reply, a thread start, a spin or a pitch. */
  kind?: 'reply' | 'start' | 'spin' | 'pitch';
}

async function round(o: Options = {}) {
  const kind = o.kind ?? 'reply';
  const calls: { fn: string; args: Record<string, any> }[] = [];
  const chats: any[] = [];
  const puts: string[] = [];
  const removed: string[] = [];
  const log: string[] = [];
  const pick = {
    staff: STAFF, office: 'member', trigger: 'named', subject: null, cardSlot: false, mustSpin: false, reaimed: false,
    thread: kind === 'start' ? null : THREAD, quoting: kind === 'reply' ? ACT : null, act: kind === 'spin' ? ACT : null, startThread: kind === 'start' || kind === 'spin',
  };
  const settings = { ...dividedWorld.settings, drawings: o.settings === undefined ? { weekly: 5, perPersona: 2 } : o.settings, ...(o.postMaxLength ? { postMaxLength: o.postMaxLength } : {}) } as Record<string, unknown>;
  if (o.settings === null) delete settings['drawings'];
  const instance = {
    ...dividedWorld, settings,
    system: {
      ...dividedWorld.system, pitchSourceLine: 'Source: {url}', drawing: { sprites: [ready] },
      roster: dividedWorld.system.roster.map((p) => (p.key === STAFF ? { ...p, draws: DRAWS, ...o.persona } : p)),
    },
  } as unknown as typeof dividedWorld;
  const wrote = (fn: string) => {
    if (o.postFails) throw new DatabaseError(`${fn}: refused`, '55000', 400, 'refused');
  };
  const db = {
    async rpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
      calls.push({ fn, args });
      log.push(fn);
      const out = ((): unknown => {
        switch (fn) {
          case 'instance_settings': return { economy: dividedWorld.settings.economy, systemEnabled: true, pool: dividedWorld.settings.pool, ...(o.settings === null ? {} : { drawings: o.settings ?? { weekly: 5, perPersona: 2 } }), ...(o.postMaxLength ? { postMaxLength: o.postMaxLength } : {}) };
          case 'claim_pool_round': return 'round-1';
          case 'pool_day_started': return true;
          case 'sessions_day': return [{ staff: STAFF, session: 1, startsAt: '2026-11-04T17:00:00.000Z', endsAt: '2026-11-04T18:00:00.000Z' }];
          case 'pool_context': return { season: { startsAt: Date.parse('2026-10-01T00:00:00Z'), endsAt: Date.parse('2026-12-30T00:00:00Z') }, boss: null, predecessor: null, offices: { [STAFF]: 'member' }, characters: {}, boards: { [GENERAL]: 'general' } };
          case 'pool_orphans': return [];
          case 'pool_week': return { spent: 0, threads: 0, today: [] };
          case 'kept_picks': return kind !== 'pitch' && args.on_day === '2026-11-04' ? [{ staff: STAFF, pick }] : [];
          case 'on_system_board': return [];
          case 'pool_read': return { title: 'A thread', self: null, posts: [{ act: ACT, seq: 1, at: '2026-11-04T09:00:00.000Z', author: 'ann', name: 'Ann', pronouns: null, body: 'Hello there.', replyTo: null, quotes: [] }] };
          case 'staff_career': return { led: [], offices: [] };
          case 'staff_memory_latest': case 'staff_day_last': case 'staff_points_latest': return null;
          case 'staff_diary': case 'staff_loose_ends': case 'staff_notes_recent': return [];
          case 'character_faces': return {};
          case 'pool_record': return { moves: [], rules: [], order: null };
          case 'open_pitches': return kind === 'pitch' ? [{ id: 1, staff: STAFF, board: 'general', subject: 'Pipes', source_kind: 'feed', source_text: 'A pipe is found', source_url: 'http://news.example/story', at: '2026-11-04T09:00:00.000Z' }] : [];
          case 'pitch_boards': return [{ slug: 'general', name: 'General' }];
          case 'write_staff_act': wrote(fn); return { id: 'post-1' };
          case 'write_staff_thread': case 'write_staff_spin': wrote(fn); return { thread: { id: 'thread-1' }, act: { id: 'post-1' } };
          case 'write_pitch_thread': wrote(fn); return { status: 'written', board: 'general', thread: { id: 'thread-1' }, act: { id: 'post-1' } };
          case 'pass_pitch': return { status: 'passed' };
          case 'write_staff_note': return 1;
          case 'record_pool_spend': return null;
          case 'drawing_room': return { room: o.room ?? true, sprites: [mine], recent: ['A drain at dusk.'] };
          case 'claim_drawing': return o.claim === undefined ? 'd1' : o.claim;
          case 'keep_drawing': case 'fail_drawing': return null;
          case 'post_drawing':
            if (o.postDrawingFails) throw new DatabaseError('post_drawing: no', '55000', 400, 'no');
            return null;
          default: throw new Error(`the fake database has no ${fn}`);
        }
      })();
      return out as T;
    },
  };
  let now = NOW;
  let drawn = 0;
  const answer = o.answer ?? (kind === 'pitch' ? { decision: 'write', title: 'Pipes', words: WORDS, reason: '', picture: ASK } : { words: WORDS, ...(kind === 'reply' ? {} : { title: 'Pipes' }), picture: ASK });
  const models = {
    async chat(r: any) {
      chats.push(r);
      let value: unknown = answer;
      if (r.duty === 'drawing') value = ++drawn <= 2 ? { drawing: DRAWING } : { description: o.seen ?? SEEN, motion: 'Still.', words: 'None.' };
      else {
        // As the model layer does: a field the call's rules do not name is dropped.
        value = Object.fromEntries(Object.entries(value as object).filter(([k]) => k in r.rules.fields));
        if (o.usedAfter !== undefined) now = NOW - (o.used ?? 0) + o.usedAfter;
      }
      return { value, usage: {}, provider: 'fake', model: 'fake', trims: [], retries: 0, costMicrodollars: 0 } as any;
    },
    async complete() { return { value: 'Old words.', usage: {}, provider: 'fake', model: 'fake', trims: [], retries: 0, costMicrodollars: 0 } as any; },
  };
  const studio: Studio = {
    storage: { async put(name) { log.push('put'); puts.push(name); }, async remove(names) { removed.push(...names); } },
    file: () => 'new-1.png',
  };
  const run = runChatter as (...a: unknown[]) => ReturnType<typeof runChatter>;
  const out = await run(db, models, instance, SLOT, () => now, NOW - (o.used ?? 0), async () => {}, ...(o.studio === false ? [] : [studio]));
  assert.equal(out.status, 'ok');
  assert.ok(out.status === 'ok');
  const of = (fn: string) => calls.filter((c) => c.fn === fn).map((c) => c.args);
  const chatter = chats.find((c) => c.duty !== 'drawing');
  const record = (kind === 'pitch' ? out.pitches?.[0] : out.picks[0]) as unknown as { status: string; drawing?: unknown } | undefined;
  const body = (): string => {
    if (kind === 'reply') return of('write_staff_act')[0]?.['payload']?.body;
    const fn = kind === 'start' ? 'write_staff_thread' : kind === 'spin' ? 'write_staff_spin' : 'write_pitch_thread';
    return of(fn)[0]?.['body'];
  };
  return { of, log, chats, chatter, record, body, puts, removed, offered: () => 'picture' in (chatter.schema as { properties: object }).properties };
}

const DRAWING_FNS = ['drawing_room', 'claim_drawing', 'keep_drawing', 'post_drawing', 'fail_drawing'];
const none = (r: Awaited<ReturnType<typeof round>>) => assert.deepEqual(r.log.filter((f) => DRAWING_FNS.includes(f)), []);
const whyOf = (drawing: unknown) => (drawing as { why?: unknown } | undefined)?.why;

for (const kind of ['reply', 'pitch'] as const) {
  test(`1. [holds] without a studio a ${kind} is written as today`, async () => {
    const r = await round({ kind, studio: false });
    none(r);
    assert.equal(r.offered(), false);
    assert.equal(r.body(), kind === 'pitch' ? `${WORDS}\n\n${LINE}` : WORDS);
  });
}

for (const kind of ['reply', 'start', 'spin', 'pitch'] as const) {
  test(`2, 3. a ${kind} is asked about a picture once and offered it`, async () => {
    const r = await round({ kind });
    assert.deepEqual(r.of('drawing_room'), [{ staff_key: STAFF }]);
    assert.equal(r.offered(), true);
    for (const part of [DRAWS, 'A drain at dusk.']) assert.ok(r.chatter.system.includes(part), part);
  });
}

const notAsked: [string, Options][] = [
  ['a persona with no draws', { persona: { draws: undefined } }], ['no drawings setting', { settings: null }],
  ['a weekly of 0', { settings: { weekly: 0, perPersona: 2 } }], ['a perPersona of 0', { settings: { weekly: 5, perPersona: 0 } }],
];
for (const [what, o] of notAsked) {
  test(`2. [holds] with ${what} nothing is said of pictures`, async () => {
    const r = await round(o);
    none(r);
    assert.equal(r.offered(), false);
    assert.ok(!r.chatter.system.includes('picture.shows'));
    assert.equal(r.body(), WORDS);
  });
}

test('2. [holds] a persona on the old voice is not asked about a picture', async () => {
  const r = await round({ persona: { voice: 'oldVoice' } });
  none(r);
});

for (const [what, o] of [['there is no room', { room: false }], ['84 seconds are left', { used: 36_000 }]] as const) {
  test(`3. where ${what}, the picture is not offered and the prompt says none can be made`, async () => {
    const r = await round(o);
    const unasked = await round({ persona: { draws: undefined } });
    assert.equal(r.of('drawing_room').length, 1);
    assert.equal(r.offered(), false);
    assert.notEqual(r.chatter.system, unasked.chatter.system);
    assert.ok(!r.chatter.system.includes('picture.shows') && !r.chatter.system.includes(DRAWS));
    assert.equal(r.body(), WORDS);
    assert.deepEqual(r.of('claim_drawing'), []);
  });
}

test('3. with 85 seconds left it is offered', async () => {
  assert.equal((await round({ used: 35_000 })).offered(), true);
});

for (const kind of ['reply', 'start', 'spin'] as const) {
  test(`4, 5, 6, 10. a ${kind} is drawn before it is written, ends in its tail, and is tied to its post`, async () => {
    const r = await round({ kind });
    assert.equal(r.body(), BODY);
    const write = r.log.findIndex((f) => f.startsWith('write_staff_') && f !== 'write_staff_note');
    assert.ok(r.log.indexOf('keep_drawing') >= 0 && r.log.indexOf('keep_drawing') < write, r.log.join());
    assert.ok(r.log.indexOf('post_drawing') > write, r.log.join());
    assert.deepEqual(r.of('post_drawing'), [{ drawing: 'd1', post: 'post-1' }]);
    assert.equal(r.record?.drawing, 'd1');
  });
}

test('4. it is drawn with the sprites of drawing_room and the ready-made ones of the instance', async () => {
  const r = await round();
  assert.deepEqual((r.of('keep_drawing')[0]?.['sprites'] as { name: string }[] | undefined)?.map((s) => s.name), ['mine']);
  assert.ok(r.body().includes('[size=1]Ball by Bo[/size]'));
});

test('5. in a pitched thread the source line comes last', async () => {
  const r = await round({ kind: 'pitch' });
  const body = r.body();
  assert.ok(body.startsWith(BODY), body);
  assert.ok(body.endsWith(`\n${LINE}`) && body.split(LINE).length === 2, body);
  assert.deepEqual(r.of('post_drawing'), [{ drawing: 'd1', post: 'post-1' }]);
  assert.equal(r.record?.drawing, 'd1');
});

test('4. with 60 seconds left after the answer it is drawn', async () => {
  assert.equal((await round({ usedAfter: 60_000 })).body(), BODY);
});

test('4, 7, 10. with under 60 seconds left it is not drawn, and the words go alone', async () => {
  const r = await round({ usedAfter: 61_000 });
  assert.equal(r.offered(), true);
  assert.deepEqual(r.of('claim_drawing'), []);
  assert.equal(r.body(), WORDS);
  assert.equal(typeof whyOf(r.record?.drawing), 'string');
});

test('7, 10. where it is not drawn the post is written with the words alone', async () => {
  const r = await round({ claim: null });
  assert.equal(r.of('claim_drawing').length, 1);
  assert.equal(r.body(), WORDS);
  assert.deepEqual(r.of('post_drawing'), []);
  assert.equal(typeof whyOf(r.record?.drawing), 'string');
});

test('7. where the tail does not fit the post, the words go alone and the drawing is dropped', async () => {
  const r = await round({ postMaxLength: 150, seen: 'very long words '.repeat(15).trim() });
  assert.equal(r.body(), WORDS);
  assert.equal(r.of('fail_drawing')[0]?.['drawing'], 'd1');
  assert.deepEqual(r.removed, ['new-1.png']);
  assert.deepEqual(r.of('post_drawing'), []);
  assert.equal(typeof whyOf(r.record?.drawing), 'string');
});

for (const kind of ['reply', 'start', 'spin', 'pitch'] as const) {
  test(`8. where a ${kind} is not written, the drawing is dropped and its file removed`, async () => {
    const r = await round({ kind, postFails: true });
    assert.equal(r.of('fail_drawing')[0]?.['drawing'], 'd1');
    assert.deepEqual(r.removed, ['new-1.png']);
    assert.deepEqual(r.of('post_drawing'), []);
  });
}

test('9. [holds] an answer with no picture claims nothing', async () => {
  const r = await round({ answer: { words: WORDS } });
  assert.deepEqual(r.of('claim_drawing'), []);
  assert.equal(r.body(), WORDS);
});

test('9. [holds] a pitch passed claims nothing', async () => {
  const r = await round({ kind: 'pitch', answer: { decision: 'pass', title: '', words: '', reason: 'No.', picture: ASK } });
  assert.deepEqual(r.of('claim_drawing'), []);
  assert.equal(r.of('pass_pitch').length, 1);
});

test('10. a failure of post_drawing loses nothing that is written', async () => {
  const r = await round({ postDrawingFails: true });
  assert.equal(r.of('post_drawing').length, 1);
  assert.equal(r.record?.status, 'posted');
  assert.equal(r.body(), BODY);
  assert.deepEqual(r.removed, []);
  assert.deepEqual(r.of('fail_drawing'), []);
});
