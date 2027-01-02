// Reactions in a persona's answer: what is offered, what the prompt says, what an answer keeps, and when each lands.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { feelingsOf, LINGER_MINUTES, reactionsSchema, reactionWords, repairReactions, scatter, VISIT_REACTIONS_MOST, type OfferedReactions } from './reactions.ts';
import type { ReactionKind } from '../rules/types.ts';

const feelings = [{ key: 'fire', emoji: '🔥' }, { key: 'tomato', emoji: '🍅' }, { key: 'salute', emoji: '🫡' }];
const ABOUT = 'Ann played Whoops! on it';
const offered = (o: Partial<OfferedReactions> = {}): OfferedReactions => ({
  on: [{ act: 'a12', name: '12' }, { act: 'a12a', name: '12a', about: ABOUT }, ...[13, 14, 15, 16, 17, 18, 19].map((n) => ({ act: `a${n}`, name: String(n) }))],
  feelings, cap: 3, left: [], ...o,
});
const kept = (raw: unknown, o = offered()) => repairReactions(raw, o).reactions.map((r) => [r.act, r.kind]);

test('the feelings are the kinds in order, without the retired', () => {
  const kinds: ReactionKind[] = [
    { key: 'fire', emoji: '🔥', quadrant: 'excitedPositive' },
    { key: 'crickets', emoji: '🦗', quadrant: 'boredNegative', retired: true },
    { key: 'salute', emoji: '🫡', quadrant: 'calmPositive' },
  ];
  assert.deepEqual(feelingsOf(kinds).map((f) => [f.key, f.emoji]), [['fire', '🔥'], ['salute', '🫡']]);
});

test('the schema is an array of closed objects of `on` and `feeling`, with no maxItems', () => {
  const s = reactionsSchema(offered()) as any;
  assert.equal(s.type, 'array');
  assert.equal(s.items.type, 'object');
  assert.deepEqual(Object.keys(s.items.properties).sort(), ['feeling', 'on']);
  assert.equal(s.items.properties.on.type, 'string');
  assert.deepEqual(s.items.properties.feeling.enum, ['fire', 'tomato', 'salute']);
  assert.deepEqual([...s.items.required].sort(), ['feeling', 'on']);
  assert.equal(s.items.additionalProperties, false);
  assert.ok(!JSON.stringify(s).includes('maxItems'));
});

test('the words hold the feelings, each post by number, each play\'s description, the persona\'s line and what is left, and none of the game\'s words', () => {
  const line = 'You salute anything with a cape.';
  const words = reactionWords(offered({ line }));
  for (const f of feelings) { assert.ok(words.includes(f.key), f.key); assert.ok(words.includes(f.emoji), f.emoji); }
  for (const p of offered().on) assert.ok(words.includes(`#${p.name}`), `#${p.name}`);
  assert.ok(words.includes(ABOUT));
  assert.ok(words.includes(line));
  const count = (text: string, part: string) => text.split(part).length - 1;
  const withLeft = reactionWords(offered({ line, left: [{ act: 'a12a', kind: 'salute' }] }));
  assert.ok(count(withLeft, '12a') > count(words, '12a'), 'the post of the reaction left');
  assert.ok(count(withLeft, 'salute') > count(words, 'salute'), 'its key');
  for (const word of [/\bAura\b/, /\bclass\b/, /\bHype\b/, /\bHeat\b/, /\bCalm\b/, /\bGroan\b/]) assert.doesNotMatch(withLeft, word);
});

test('an answer keeps the posts and feelings offered, however the number is written', () => {
  assert.deepEqual(kept([{ on: '12', feeling: 'fire' }]), [['a12', 'fire']]);
  for (const on of ['#12', ' 12 ', 12]) assert.deepEqual(kept([{ on, feeling: 'fire' }]), [['a12', 'fire']], JSON.stringify(on));
  assert.deepEqual(kept([{ on: '12A', feeling: 'fire' }]), [['a12a', 'fire']]);
});

test('an item with a post or a feeling not offered, or that is no object, is dropped with a trim, and the rest stand', () => {
  const raw = [{ on: '99', feeling: 'fire' }, { on: '12', feeling: 'crickets' }, 'fire', null, 7, {}, { on: '13', feeling: 'fire' }];
  const out = repairReactions(raw, offered());
  assert.deepEqual(out.reactions, [{ act: 'a13', kind: 'fire' }]);
  assert.ok(out.trims.length >= 6, `a trim for each item dropped: ${out.trims.length}`);
});

test('the same post and feeling counts once, and not at all where it is left already', () => {
  const twice = repairReactions([{ on: '12', feeling: 'fire' }, { on: '#12', feeling: 'fire' }], offered());
  assert.deepEqual(twice.reactions, [{ act: 'a12', kind: 'fire' }]);
  assert.ok(twice.trims.length >= 1);
  const left = repairReactions([{ on: '12', feeling: 'fire' }], offered({ left: [{ act: 'a12', kind: 'fire' }] }));
  assert.deepEqual(left.reactions, []);
  assert.ok(left.trims.length >= 1);
});

test('one post takes at most the cap, counting what is left', () => {
  const raw = [{ on: '12', feeling: 'tomato' }, { on: '12', feeling: 'salute' }];
  const out = repairReactions(raw, offered({ cap: 2, left: [{ act: 'a12', kind: 'fire' }] }));
  assert.deepEqual(out.reactions, [{ act: 'a12', kind: 'tomato' }]);
  assert.ok(out.trims.length >= 1);
  assert.deepEqual(kept([{ on: '12', feeling: 'fire' }, ...raw], offered({ cap: 2 })), [['a12', 'fire'], ['a12', 'tomato']]);
});

test('one answer keeps the first six in all', () => {
  assert.equal(VISIT_REACTIONS_MOST, 6);
  const out = repairReactions([12, 13, 14, 15, 16, 17, 18, 19].map((n) => ({ on: String(n), feeling: 'fire' })), offered());
  assert.deepEqual(out.reactions.map((r) => r.act), ['a12', 'a13', 'a14', 'a15', 'a16', 'a17']);
  assert.ok(out.trims.length >= 1);
});

test('no list keeps none, and nothing throws', () => {
  assert.deepEqual(kept([{ on: '12', feeling: 'fire' }]), [['a12', 'fire']]);
  for (const raw of [undefined, null, 'fire', 7, true, {}, { on: '12', feeling: 'fire' }]) assert.deepEqual(kept(raw), [], JSON.stringify(raw));
  for (const item of [[], { on: {}, feeling: 'fire' }, { on: '12', feeling: {} }, { on: null, feeling: null }]) assert.deepEqual(kept([item]), [], JSON.stringify(item));
});

/** Draws from a fixed list, counting them. */
const draws = (values: readonly number[]) => { let n = 0; return { rng: () => values[n++ % values.length]!, count: () => n }; };

test('the times are sorted, from the start to an hour past the visit\'s end, one draw each, and not rounded to the minute', () => {
  assert.equal(LINGER_MINUTES, 60);
  const from = Date.parse('2026-11-04T17:30:00.000Z');
  const endsAt = from + 45 * 60_000;
  const values = [0.987654, 0, 0.123456, 0.5004, 0.999999];
  const d = draws(values);
  const times = scatter(5, from, endsAt, d.rng);
  assert.equal(times.length, 5);
  assert.equal(d.count(), 5);
  assert.deepEqual(times, [...times].sort((a, b) => a - b));
  for (const t of times) assert.ok(t >= from && t < endsAt + 60 * 60_000, String(t));
  assert.ok(times.some((t) => t % 60_000 !== 0));
  assert.deepEqual(scatter(5, from, endsAt, draws(values).rng), times);
  assert.deepEqual(scatter(0, from, endsAt, draws(values).rng), []);
});

test('where the visit has ended already, each time is within an hour of the start', () => {
  const from = Date.parse('2026-11-04T17:30:00.000Z');
  const times = scatter(3, from, from - 30 * 60_000, draws([0, 0.5, 0.999999]).rng);
  assert.equal(times.length, 3);
  for (const t of times) assert.ok(t >= from && t < from + 60 * 60_000, String(t));
});
