import { test } from 'node:test';
import assert from 'node:assert/strict';
import { instance } from '../index.ts';
import { instanceProblems } from '../../../engine/rules/instance.ts';

// The staff loop, Task 6 (docs/plans/2026-12-21-staff-loop-plan.md): coolguy2003, the fourth persona and the first member the seed seats.
// `length` and `firstMembers` are read through casts, so the file type-checks on a base whose Persona and SystemContent lack them.
//
// Not decided by the Spec, so not asserted: his title, signature, temperament and every other string; the habits' hours; his pet rules and weakness; whether `length.usual` is any particular text;
// how a star rating is written (the case looks for the star glyphs and the words "stars" and "rating" next to a digit); whether his beats must be a particular number.

type Person = (typeof instance.system.roster)[number];
const roster = instance.system.roster;
const coolguy = roster[3] as (Person & { length?: { usual?: unknown; most?: unknown } }) | undefined;
const sys = instance.system as unknown as { firstMembers?: readonly string[] };

test('the roster has four personas, in the order fangame, ontopic, quality-control, coolguy', () => {
  assert.deepEqual(roster.map((p) => p.key), ['fangame', 'ontopic', 'quality-control', 'coolguy']);
});

test('the fourth is coolguy2003, he/him, on the chat voice, with at most 300 characters', () => {
  assert.ok(coolguy, 'there is no fourth persona');
  assert.equal(coolguy.name, 'coolguy2003');
  assert.equal(coolguy.voice, 'chat');
  assert.equal(coolguy.pronouns?.subject, 'he');
  assert.equal(coolguy.length?.most, 300);
  assert.equal(typeof coolguy.length?.usual, 'string');
});

test('his self-prompt holds no heading format of another core: no "The verdict:", no "DECLINED", no star rating', () => {
  assert.ok(coolguy, 'there is no fourth persona');
  const prompt = coolguy.selfPrompt;
  assert.ok(prompt.length > 0, 'a self-prompt of his own');
  assert.ok(!prompt.includes('The verdict:'), 'The verdict:');
  assert.ok(!prompt.includes('DECLINED'), 'DECLINED');
  assert.ok(!/[★☆⭐]/u.test(prompt), 'a star glyph');
  assert.ok(!/\d\s*(\/\s*\d+\s*)?stars?\b/i.test(prompt) && !/\brating:\s*\d/i.test(prompt), 'a star rating');
});

test('the first members are coolguy and no one else', () => {
  assert.deepEqual(sys.firstMembers, ['coolguy']);
});

test('[holds] firstStaff and firstBoss are as they were', () => {
  assert.equal(instance.system.firstBoss, 'fangame');
  assert.deepEqual([...instance.system.firstStaff], ['ontopic', 'quality-control']);
});

test('every one of his beats is a board of the instance that is not The System\'s', () => {
  assert.ok(coolguy, 'there is no fourth persona');
  assert.ok(coolguy.beats.length > 0, 'he has beats');
  const own = new Map(instance.boards.map((b) => [b.slug, b]));
  for (const slug of coolguy.beats) {
    const board = own.get(slug);
    assert.ok(board, `${slug} is not a board of the instance`);
    assert.notEqual(board.system, true, `${slug} is The System's board`);
  }
});

test('[holds] the instance as a whole has no problem', () => {
  assert.deepEqual(instanceProblems(instance), []);
});
