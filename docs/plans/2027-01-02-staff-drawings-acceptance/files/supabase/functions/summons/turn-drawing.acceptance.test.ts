/** Acceptance for Task 7 of docs/plans/2027-01-02-staff-drawings-plan.md: a staff turn draws. The database, the models and the storage are fakes. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runSummons } from './core.ts';
import type { Studio } from '../_shared/drawing.ts';
import { DatabaseError } from '../_shared/rpc.ts';
import { instance as dividedWorld } from '../../../instances/divided-world/index.ts';

const SLOT = '2026-11-04T17:37:00.000Z';
const NOW = Date.parse(SLOT);
const STAFF = 'fangame';
const GENERAL = '11111111-1111-4111-8111-111111111111';
const THREAD = '33333333-3333-4333-8333-333333333331';
const OWN = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1';
const REPLY = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1';
const WORDS = 'Behold my handiwork.';
const ASK = { shows: 'A hill with a pipe.', caption: 'Level one' };
const SEEN = 'A red square on blue.';
const BODY = `${WORDS}\n\n[img=${SEEN}]drawing:new-1.png[/img]\nLevel one`;
const mine = { name: 'mine', colors: { a: '#00ff00' }, rows: ['a'] };

interface Options {
  studio?: boolean;
  /** The run and the visit: milliseconds of the run used when it is asked and after the answer, and of the visit left at the start. */
  usedAfter?: number;
  visitLeft?: number;
  office?: 'member' | 'mod';
  postFails?: boolean;
  postDrawingFails?: boolean;
  claim?: string | null;
  answer?: Record<string, unknown>;
}

async function turn(o: Options = {}) {
  const office = o.office ?? 'member';
  const calls: { fn: string; args: Record<string, any> }[] = [];
  const log: string[] = [];
  const chats: any[] = [];
  const removed: string[] = [];
  const instance = {
    ...dividedWorld,
    settings: { ...dividedWorld.settings, drawings: { weekly: 5, perPersona: 2 } },
    system: {
      ...dividedWorld.system, drawing: { sprites: [] },
      roster: dividedWorld.system.roster.map((p) => (p.key === STAFF ? { ...p, draws: 'wax crayon maps of sewers' } : p)),
    },
  } as unknown as typeof dividedWorld;
  const post = (act: string, seq: number, author: string, name: string, body: string) => ({ act, seq, at: '2026-11-04T16:00:00.000Z', author, name, pronouns: null, body, replyTo: null, quotes: [] });
  const db = {
    async rpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
      calls.push({ fn, args });
      log.push(fn);
      const out = ((): unknown => {
        switch (fn) {
          case 'instance_settings': return { economy: dividedWorld.settings.economy, systemEnabled: true, pool: dividedWorld.settings.pool, drawings: { weekly: 5, perPersona: 2 } };
          case 'sessions_awake': return [{ staff: STAFF, session: 1, spent: 0, spentByThread: {}, startsAt: '2026-11-04T17:00:00.000Z', endsAt: new Date(NOW + (o.visitLeft ?? 1_800_000)).toISOString(), overtimeLeft: 30 }];
          case 'pool_context': return { season: { startsAt: Date.parse('2026-10-01T00:00:00Z'), endsAt: Date.parse('2026-12-30T00:00:00Z') }, boss: null, predecessor: null, offices: { [STAFF]: office }, characters: {}, boards: { [GENERAL]: 'general' } };
          case 'turn_chars_since': return 0;
          case 'pool_waiting': return [{ staff: STAFF, thread: THREAD, heat: 1, replies: [{ act: REPLY, author: 'ann', at: '2026-11-04T16:00:00.000Z' }] }];
          case 'pool_read': return { title: 'A thread', self: 'self-x', posts: [post(OWN, 1, 'self-x', 'FanGaME', 'My first words.'), post(REPLY, 2, 'ann', 'Ann', 'Draw us something?')] };
          case 'pool_record': return { moves: [], rules: [], order: null };
          case 'staff_points_latest': case 'staff_memory_latest': case 'staff_day_last': return null;
          case 'staff_career': return { led: [], offices: [] };
          case 'staff_diary': case 'staff_loose_ends': case 'staff_notes_recent': case 'owed_answer': return [];
          case 'character_faces': return {};
          case 'open_request': return false;
          case 'thread_place': return GENERAL;
          case 'mod_standing': return { office: 'mod', allowance: 1, order: null, beat: [{ id: GENERAL, name: 'general' }] };
          case 'mod_group_context': return { conferred: [], characters: [] };
          case 'write_staff_turn':
            if (o.postFails) throw new DatabaseError('write_staff_turn: refused', '55000', 400, 'refused', 'kayfabb.refusal');
            return { turn: 1, post: { id: 'post-1' }, ...(args.in_ruling ? { ruling: { ruling: 'reject', move: null, existing: false } } : {}) };
          case 'record_turn_attempt': return 1;
          case 'pass_summons': return [];
          case 'write_staff_note': return 1;
          case 'record_staff_call': return { recorded: true, attempt: 1 };
          case 'drawing_room': return { room: true, sprites: [mine], recent: [] };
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
  const models = {
    async chat(r: any) {
      chats.push(r);
      let value: unknown = o.answer ?? { words: WORDS, picture: ASK, ...(office === 'mod' ? { request: { reply: '2', ruling: 'reject' } } : {}) };
      if (r.duty === 'drawing') value = ++drawn <= 2 ? { drawing: 'bg #00f\nput mine 5 5 4' } : { description: SEEN, motion: 'Still.', words: 'None.' };
      else {
        // As the model layer does: a field the call's rules do not name is dropped.
        value = Object.fromEntries(Object.entries(value as object).filter(([k]) => k in r.rules.fields));
        if (o.usedAfter !== undefined) now = NOW + o.usedAfter;
      }
      return { value, usage: {}, provider: 'fake', model: 'fake', trims: [], retries: 0, costMicrodollars: 0 } as any;
    },
    async complete() { return { value: 'Old words.', usage: {}, provider: 'fake', model: 'fake', trims: [], retries: 0, costMicrodollars: 0 } as any; },
  };
  const studio: Studio = { storage: { async put() { log.push('put'); }, async remove(names) { removed.push(...names); } }, file: () => 'new-1.png' };
  const run = runSummons as (...a: unknown[]) => ReturnType<typeof runSummons>;
  const out = await run(db, models, instance, SLOT, () => now, NOW, async () => {}, ...(o.studio === false ? [] : [studio]));
  assert.ok(out.status === 'ok', out.status);
  assert.equal(out.turns.length, 1);
  const of = (fn: string) => calls.filter((c) => c.fn === fn).map((c) => c.args);
  const chatter = chats.find((c) => c.duty !== 'drawing');
  const record = out.turns[0] as unknown as { status: string; why?: string; drawing?: unknown };
  return { of, log, chatter, record, removed, body: () => of('write_staff_turn')[0]?.['body'] as string, offered: () => 'picture' in (chatter.schema as { properties: object }).properties };
}

const DRAWING_FNS = ['drawing_room', 'claim_drawing', 'keep_drawing', 'post_drawing', 'fail_drawing'];
const whyOf = (drawing: unknown) => (drawing as { why?: unknown } | undefined)?.why;

test('1. [holds] without a studio a turn is written as today', async () => {
  const r = await turn({ studio: false });
  assert.deepEqual(r.log.filter((f) => DRAWING_FNS.includes(f)), []);
  assert.equal(r.offered(), false);
  assert.equal(r.record.status, 'taken');
  assert.equal(r.body(), WORDS);
});

test('2, 4, 5, 6, 10. a reply is offered a picture, drawn before it is written and tied to its post', async () => {
  const r = await turn();
  assert.deepEqual(r.of('drawing_room'), [{ staff_key: STAFF }]);
  assert.equal(r.offered(), true);
  assert.equal(r.body(), BODY);
  const write = r.log.indexOf('write_staff_turn');
  assert.ok(r.log.indexOf('keep_drawing') >= 0 && r.log.indexOf('keep_drawing') < write && r.log.indexOf('post_drawing') > write, r.log.join());
  assert.deepEqual(r.of('post_drawing'), [{ drawing: 'd1', post: 'post-1' }]);
  assert.equal(r.record.drawing, 'd1');
});

test('5. a reply that rules on a request ends in its drawing too', async () => {
  const r = await turn({ office: 'mod' });
  assert.ok(r.of('write_staff_turn')[0]?.['in_ruling'], 'the control: the turn rules');
  assert.equal(r.body(), BODY);
  assert.deepEqual(r.of('post_drawing'), [{ drawing: 'd1', post: 'post-1' }]);
});

test('3. a reply is not offered a picture with under 85 seconds of its visit left', async () => {
  const r = await turn({ visitLeft: 84_000 });
  assert.equal(r.of('drawing_room').length, 1);
  assert.equal(r.offered(), false);
  assert.ok(!r.chatter.system.includes('picture.shows'));
  assert.equal(r.body(), WORDS);
  assert.deepEqual(r.of('claim_drawing'), []);
});

test('3. with 85 seconds of its visit left it is offered', async () => {
  assert.equal((await turn({ visitLeft: 85_000 })).offered(), true);
});

test('4, 7, 10. with under 60 seconds of its visit left after the answer it is not drawn', async () => {
  const r = await turn({ visitLeft: 100_000, usedAfter: 41_000 });
  assert.equal(r.offered(), true);
  assert.deepEqual(r.of('claim_drawing'), []);
  assert.equal(r.body(), WORDS);
  assert.equal(typeof whyOf(r.record.drawing), 'string');
});

test('4, 7. with under 60 seconds of the run left after the answer it is not drawn', async () => {
  const r = await turn({ usedAfter: 61_000 });
  assert.equal(r.offered(), true);
  assert.deepEqual(r.of('claim_drawing'), []);
  assert.equal(r.body(), WORDS);
});

test('7, 10. where it is not drawn the turn is written with the words alone', async () => {
  const r = await turn({ claim: null });
  assert.equal(r.of('claim_drawing').length, 1);
  assert.equal(r.body(), WORDS);
  assert.deepEqual(r.of('post_drawing'), []);
  assert.equal(typeof whyOf(r.record.drawing), 'string');
});

test('8. where the turn is not written, the drawing is dropped and its file removed', async () => {
  const r = await turn({ postFails: true });
  assert.equal(r.of('fail_drawing')[0]?.['drawing'], 'd1');
  assert.deepEqual(r.removed, ['new-1.png']);
  assert.deepEqual(r.of('post_drawing'), []);
});

test('9. [holds] an answer with no picture claims nothing', async () => {
  const r = await turn({ answer: { words: WORDS } });
  assert.deepEqual(r.of('claim_drawing'), []);
  assert.equal(r.body(), WORDS);
});

test('10. a failure of post_drawing loses nothing that is written', async () => {
  const r = await turn({ postDrawingFails: true });
  assert.equal(r.of('post_drawing').length, 1);
  assert.equal(r.record.status, 'taken');
  assert.equal(r.body(), BODY);
  assert.deepEqual(r.removed, []);
  assert.deepEqual(r.of('fail_drawing'), []);
});
