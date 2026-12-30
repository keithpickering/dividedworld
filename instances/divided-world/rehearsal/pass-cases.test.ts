// The pass trial's inputs (docs/plans/2026-12-29-summoned-staff-plan.md, Task 7): each written summons as the deployed run would put it to the model.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { passCases } from './pass-cases.ts';
import { PASS_SUMMONSES } from './pass-summonses.ts';
import { instance } from '../index.ts';
import { chatterPrompt, STAFF_TURN_PREMISE, TURN_PREMISE } from '../../../engine/system/chatter.ts';
import { mentionIds } from '../../../engine/bbcode/parse.ts';

const cases = passCases(instance);

test('every written summons is a case of its persona, with its label and whether it is a request', () => {
  assert.equal(cases.length, Object.values(PASS_SUMMONSES).reduce((n, list) => n + list.length, 0));
  assert.equal(new Set(cases.map((c) => c.key)).size, cases.length);
  for (const [staff, list] of Object.entries(PASS_SUMMONSES)) {
    const mine = cases.filter((c) => c.staff === staff);
    assert.deepEqual(mine.map((c) => [c.label, c.request, c.title]), list.map((s) => [s.label, s.request === true, s.title]), staff);
  }
});

test('a Mod is asked in office with a ruling it can grant, and coolguy as a member with none', () => {
  for (const c of cases) {
    const { system } = chatterPrompt(c.input);
    const mod = c.staff !== 'coolguy';
    assert.equal(c.input.office, mod ? 'mod' : 'member', c.key);
    assert.equal(c.input.premise, mod ? STAFF_TURN_PREMISE : TURN_PREMISE, c.key);
    assert.equal(c.ruling !== null, mod, c.key);
    assert.equal(system.includes('rule on it in "request"'), mod, c.key);
    assert.ok(system.includes(`Whom you pass over: ${instance.system.roster.find((p) => p.key === c.staff)!.ignores}`), c.key);
    assert.equal(system.includes('a request is always answered'), mod, c.key);
    if (c.ruling) {
      assert.equal(c.ruling.facts.mod!.allowance, 2);
      assert.equal(c.ruling.facts.mod!.beat.length, 2);
      assert.ok(system.includes('Arts & Crafts ('), c.key);
      assert.ok(system.includes("expires_in_hours is from 24 to 168 hours"), c.key);
      assert.ok(c.ruling.facts.answering.every((a) => c.input.read!.posts.some((p) => p.act === a)), c.key);
    }
  }
});

test('a tag stands as the board stores one, the persona\'s own posts are marked as its own, and the answered posts reply to it', () => {
  const tagged = cases.find((c) => c.posts.some((p) => mentionIds(p.body).length > 0))!;
  assert.ok(!cases.some((c) => c.posts.some((p) => p.body.includes('{me}'))));
  assert.match(chatterPrompt(tagged.input).message, /@\[[^\]]+\]\([0-9a-f-]{36}\)/);
  const own = cases.find((c) => c.key === 'quality-control-request-asked-again')!;
  const read = own.input.read!.posts;
  assert.equal(read[1]!.marks.you, true);
  assert.equal(read[2]!.replyTo, read[1]!.act);
  assert.equal(read[0]!.replyTo, null);
  assert.deepEqual(read.map((p) => p.quotes), [[], [], []]);
  // The same character is one author each time, and no other is.
  assert.equal(read[2]!.author, read[0]!.author);
  assert.notEqual(read[1]!.author, read[0]!.author);
});

test('a turn with two callers waiting answers both, by two characters, each marked in the prompt', () => {
  const several = cases.filter((c) => c.answers > 1);
  for (const staff of Object.keys(PASS_SUMMONSES)) {
    const mine = several.filter((c) => c.staff === staff);
    assert.ok(mine.some((c) => c.label === 'covers') && mine.some((c) => c.label === 'not'), staff);
    assert.equal(mine.some((c) => c.request), staff !== 'coolguy', staff);
  }
  for (const c of several) {
    const read = c.input.read!;
    assert.equal(read.answered.length, 2, c.key);
    assert.equal(new Set(read.posts.filter((p) => read.answered.includes(p.act)).map((p) => p.author)).size, 2, c.key);
    assert.equal(chatterPrompt(c.input).message.split(' (answering)').length - 1, 2, c.key);
  }
});
