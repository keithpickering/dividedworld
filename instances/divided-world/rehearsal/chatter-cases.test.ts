// The six chatter cases of the check (docs/plans/2026-12-28-staff-meeting-plan.md, Task 2): a Boss, two Mods and three members, on the saved meetings' own threads.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chatterCases } from './chatter-cases.ts';
import { situations } from './situations.ts';
import { instance } from '../index.ts';
import { chatterPrompt } from '../../../engine/system/chatter.ts';

const excerptsOf = (key: string) => (situations.find((s) => s.key === key)!.digest['excerpts'] as { list: { act: string; thread: string; character: string; text: string; cut: boolean }[] }).list;

test('six cases: a Boss, two Mods and three members, each in the office it held in that meeting; two answer a player and one a bit', () => {
  const cases = chatterCases(instance);
  assert.deepEqual(cases.map((c) => c.input.office).sort(), ['boss', 'member', 'member', 'member', 'mod', 'mod']);
  assert.equal(new Set(cases.map((c) => c.key)).size, 6);
  for (const c of cases) assert.equal(situations.find((s) => s.key === c.situation)!.offices[c.staff], c.input.office, c.key);
  assert.equal(cases.filter((c) => c.answers === 'a player').length, 2);
  assert.equal(cases.filter((c) => c.answers === 'a bit').length, 1);
});

test('each case shows its thread\'s own words and the persona it is given, and marks the post it answers', () => {
  const planted = { ...instance, system: { ...instance.system, roster: instance.system.roster.map((p) => ({ ...p, selfPrompt: `I am the planted ${p.key}.` })) } };
  const cases = chatterCases(planted);
  assert.equal(cases.length, 6);
  for (const c of cases) {
    const { system, message } = chatterPrompt(c.input);
    assert.ok(system.includes(`I am the planted ${c.staff}.`), `${c.key}: the persona`);
    const posts = c.input.read!.posts;
    assert.ok(posts.length >= 1, `${c.key}: a thread to read`);
    for (const p of posts) {
      const saved = excerptsOf(c.situation).find((e) => e.act === p.act);
      assert.ok(saved, `${c.key}: a post that was not saved`);
      // A post the database cut to its excerpt length is marked as cut, since the persona is told every post is whole.
      assert.equal(p.body, saved.cut ? `${saved.text}…` : saved.text, c.key);
    }
    assert.ok(message.includes(posts.at(-1)!.name), `${c.key}: who wrote`);
    assert.equal(c.input.read!.answered.length, c.answers === undefined ? 0 : 1, `${c.key}: what it answers`);
    assert.equal(c.duty, c.answers === undefined ? 'chatter' : 'conversation', c.key);
    assert.deepEqual(c.input.memory, situations.find((s) => s.key === c.situation)!.memory[c.staff] ?? null, `${c.key}: its memory`);
  }
});

test('no case answers a staff character', () => {
  const cases = chatterCases(instance);
  assert.equal(cases.length, 6);
  for (const c of cases) {
    const staff = new Set(situations.find((s) => s.key === c.situation)!.characters.filter((x) => x.staff).map((x) => x.id));
    for (const act of c.input.read!.answered) assert.ok(!staff.has(excerptsOf(c.situation).find((e) => e.act === act)!.character), c.key);
  }
});
