// The builder's tests of the talk's calls: a fake model, and what is made of its answers.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { holdTalk, writeClosing, type TalkRecord } from './talk.ts';
import { DatabaseError, TransportError } from '../_shared/rpc.ts';
import { AnswerRejected, LedgerWriteFailed } from '../_shared/models/index.ts';
import { DUTY_SPECS } from '../../../engine/system/duties.ts';
import { MINUTES_MOST } from '../../../engine/system/meeting.ts';
import type { ChatRequest, Models } from '../../../engine/system/model.ts';

function fake(reply: (r: ChatRequest, n: number) => unknown) {
  const calls: ChatRequest[] = [];
  const models: Models = {
    async chat(r) {
      calls.push(r);
      // A talk that never ends must fail a test rather than hang it.
      assert.ok(calls.length <= 20, 'more calls than any talk has');
      const value = reply(r, calls.length - 1);
      if (value instanceof Error) throw value;
      return { value, usage: {}, provider: 'fake', model: 'fake', trims: [], retries: 0, costMicrodollars: 0 };
    },
    async complete(): Promise<never> { throw new Error('no completion'); },
  };
  return { models, calls };
}
const settled = { body: 'Words.', floor: 'settled', with: '' };
const hold = async (models: Models, seats = ['a', 'b', 'c']) => {
  const record: TalkRecord = { turns: [], failed: [] };
  const out = await holdTalk(models, { meeting: 7, seats, rng: () => 0.5, ask: (next, turns) => ({ system: `${next.staff} ${next.because}`, message: `${turns.length}` }) }, record);
  return { ...out, record };
};

test('each talk call is the meeting\'s duty on the light tier, for its speaker, with a schema of the others left', async () => {
  const m = fake(() => settled);
  const out = await hold(m.models);
  assert.deepEqual(m.calls.map((r) => [r.duty, r.tier, r.staff, r.meeting]), ['a', 'b', 'c'].map((s) => ['meeting', 'light', s, 7]));
  assert.deepEqual(m.calls[0]!.rules, { type: 'any', optional: true });
  assert.deepEqual((m.calls[1]!.schema as any).properties.with.enum, ['a', 'c', '']);
  assert.deepEqual(m.calls[2]!.messages, [{ role: 'user', content: '2' }]);
  assert.deepEqual(out.record, { turns: ['a', 'b', 'c'].map((staff) => ({ staff, body: 'Words.', floor: 'settled', with: null })), failed: [], ended: 'settled' });
  assert.deepEqual(out.trims, []);
});

test('a speaker that always answers blank from its first turn leaves the seats after one call', async () => {
  const m = fake((r) => (r.staff === 'b' ? { ...settled, body: '   ' } : settled));
  const out = await hold(m.models);
  assert.deepEqual(m.calls.map((r) => r.staff), ['a', 'b', 'c']);
  assert.deepEqual(out.record.turns.map((t) => t.staff), ['a', 'c']);
  assert.equal(out.record.failed.length, 1);
  assert.equal(out.record.failed[0]!.staff, 'b');
  assert.match(out.record.failed[0]!.error, /blank/);
});

test('a speaker that answers blank on a later turn leaves the seats then, and the talk ends', async () => {
  // c disagrees with a; a, asked a second time, answers blank.
  const m = fake((r, n) => (n === 2 ? { body: 'No.', floor: 'disagree', with: 'a' } : n >= 3 && r.staff === 'a' ? { ...settled, body: '' } : settled));
  const out = await hold(m.models);
  // The disagreement with the speaker who left passes to another seat (`nextSpeaker`), and a is asked no more.
  assert.deepEqual(m.calls.map((r) => r.staff), ['a', 'b', 'c', 'a', 'b']);
  assert.equal(m.calls[3]!.system, 'a disagree');
  assert.deepEqual(out.record.failed.map((f) => f.staff), ['a']);
  assert.equal(out.record.turns.length, 4);
  assert.equal(out.record.ended, 'settled');
});

test('every speaker failing ends the talk with nothing said and every failure kept', async () => {
  const m = fake(() => new AnswerRejected('the model refused', 'refusal'));
  const out = await hold(m.models);
  assert.equal(m.calls.length, 3);
  assert.deepEqual(out.record.turns, []);
  assert.deepEqual(out.record.failed.map((f) => [f.staff, f.error]), ['a', 'b', 'c'].map((s) => [s, 'the model refused']));
});

test('a talk\'s last because is how it ended', async () => {
  const wants = fake(() => ({ body: 'More.', floor: 'more', with: '' }));
  assert.equal((await hold(wants.models)).record.ended, 'faded');
  const long = fake(() => ({ body: 'No.', floor: 'disagree', with: '' }));
  assert.equal((await hold(long.models)).record.ended, 'stopped');
});

test('an infrastructure error ends the talk and is thrown, at the first turn or a later one', async () => {
  for (const [error, at] of [[new DatabaseError('x: gone', '08006', 500), 0], [new TransportError('gone'), 1], [new LedgerWriteFailed('gone'), 2]] as const) {
    const m = fake((_r, n) => (n === at ? error : settled));
    await assert.rejects(hold(m.models), (e) => e === error);
    assert.equal(m.calls.length, at + 1);
  }
});

test('a post cut to the bound is a trim on the turn it is', async () => {
  const m = fake((_r, n) => (n === 1 ? { ...settled, body: `  ${'x'.repeat(900)}  ` } : settled));
  const out = await hold(m.models);
  assert.equal(out.record.turns[1]!.body.length, 800);
  assert.deepEqual(out.trims, [{ path: 'talk[1].body', predicate: 'maxLength(800)', before: 900, after: 800 }]);
});

const close = (models: Models) => writeClosing(models, { meeting: 7, boss: 'a', system: 'S', message: 'M', schema: { type: 'object' } });

test('the closing call is the Boss\'s, on the meeting\'s own tier', async () => {
  const m = fake(() => ({ post: '  Done.  ' }));
  assert.deepEqual(await close(m.models), { post: 'Done.', note: null, trims: [] });
  const r = m.calls[0]!;
  assert.deepEqual([r.duty, r.tier, r.staff, r.meeting, r.system, r.messages], ['meeting', DUTY_SPECS.meeting.tier, 'a', 7, 'S', [{ role: 'user', content: 'M' }]]);
});

test('a closing post past the bound is cut at a sentence and recorded as the minutes\' trim', async () => {
  const long = `Short. ${'x'.repeat(MINUTES_MOST)}`;
  const out = await close(fake(() => ({ post: long })).models);
  assert.equal(out.post, 'Short.');
  assert.deepEqual(out.trims, [{ path: 'minutes', predicate: `maxLength(${MINUTES_MOST})`, before: long.length, after: 6 }]);
});

test('a closing call that fails or comes back blank gives no post and a note about the closing post', async () => {
  for (const value of [new AnswerRejected('the model refused', 'refusal'), { post: '  ' }, {}, null]) {
    const out = await close(fake(() => value).models);
    assert.equal(out.post, null, String(value));
    assert.match(out.note!, /closing post/);
    assert.match(out.note!, /no minutes/);
  }
});

test('an infrastructure error at the close is thrown', async () => {
  const error = new DatabaseError('x: gone', '08006', 500);
  await assert.rejects(close(fake(() => error).models), (e) => e === error);
});

test('a closing call that fails with a long error is noted with only the start of it', async () => {
  const out = await close(fake(() => new AnswerRejected('z'.repeat(400), 'refusal')).models);
  assert.equal(out.post, null);
  assert.equal(out.note, `The closing post could not be written (${'z'.repeat(200)}); the meeting has no minutes.`);
});

test('every post\'s call leaves the model room to think before it writes, since what it thinks counts against the same cap', async () => {
  const m = fake((r) => ('body' in ((r.schema as any).properties ?? {}) ? settled : { post: 'Words.' }));
  await hold(m.models);
  await close(m.models);
  assert.equal(m.calls.length, 4);
  for (const r of m.calls) assert.ok(r.maxTokens! >= 8_000, String(r.maxTokens));
});
