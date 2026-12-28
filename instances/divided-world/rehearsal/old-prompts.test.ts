// The old prompts (docs/plans/2026-12-28-staff-meeting-plan.md, Task 2): what the staff were told before the new ones, kept so the two can be set side by side. Held to
// distinctive sentences and not to the live instance, whose prompts change.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { withOldPrompts } from './old-prompts.ts';
import { instance } from '../index.ts';

/** An instance with none of the old words in it, so that whatever is read back came from the saved file. */
const blank = {
  ...instance,
  system: {
    ...instance.system,
    offices: { boss: { premise: 'b', answerRules: 'b' }, mod: { premise: 'm', answerRules: 'm' }, member: { premise: 'p', answerRules: 'p' } },
    realWorld: ['a subject'],
    roster: [...instance.system.roster.map((p) => ({ ...p, title: 't', selfPrompt: 's', officeLines: { boss: 'a later line' } })), { ...instance.system.roster[0]!, key: 'newcomer', title: 'Newcomer', selfPrompt: 'new', officeLines: {} }],
  },
};

test('each office and each of the four personas gets the words it had', () => {
  const old = withOldPrompts(blank);
  const offices = old.system.offices;
  assert.ok(offices.boss.premise.includes('You have been petty for years'), 'the Boss');
  assert.ok(offices.mod.premise.includes('You are a Mod Bot on Divided World'), 'the Mod');
  assert.ok(offices.member.premise.includes('You are one of the Personality Cores Gabe made'), 'the member');
  for (const office of ['boss', 'mod', 'member'] as const) assert.ok(offices[office].answerRules.includes('Answer only in the structure you are asked for'), office);
  const of = (key: string) => old.system.roster.find((p) => p.key === key)!;
  assert.equal(of('ontopic').title, 'Mod Bot: Topicality Reviewer');
  for (const key of ['fangame', 'ontopic', 'quality-control', 'coolguy']) {
    assert.ok(of(key).selfPrompt.length > 200, `${key}: selfPrompt`);
  }
  for (const key of ['fangame', 'ontopic', 'coolguy']) assert.ok(((of(key).officeLines as { boss?: string } | undefined)?.boss ?? '').length > 0, `${key}: officeLines`);
  // QC-1000 had no line for any office, so it gets none, whatever its file says now.
  assert.equal(of('quality-control').officeLines, undefined);
  assert.ok(of('fangame').selfPrompt.includes('FanGaME'));
});

test('the never-amplify list is emptied, a persona the file does not know is left as it is, and nothing given is changed', () => {
  const before = JSON.stringify(blank.system);
  const old = withOldPrompts(blank);
  assert.deepEqual([...old.system.realWorld], []);
  assert.deepEqual(old.system.roster.map((p) => p.key), blank.system.roster.map((p) => p.key));
  assert.equal(old.system.roster.at(-1)!.selfPrompt, 'new');
  assert.equal(JSON.stringify(blank.system), before);
});
