import { test } from 'node:test';
import assert from 'node:assert/strict';
import { instanceProblems } from './instance.ts';
import { instanceSeed } from '../../supabase/functions/_shared/seed.ts';
import { instance } from '../../instances/divided-world/index.ts';

// The staff loop, Task 5 (docs/plans/2026-12-21-staff-loop-plan.md): `system.firstMembers`, its check and the seed's payload.
// `firstMembers` is written through a cast, so the file type-checks on a base whose SystemContent has no such field.
//
// Divided World's three personas are the first Boss and the two first staff, so the cases that need a persona listed in neither take a copy of the third under a key of its own.
// Not decided by the Spec, so not asserted: how many problems a key that breaks two of the rules at once (not in the roster is one; being firstBoss and also in firstStaff is two different keys) gives;
// the words of a problem beyond that they name `firstMembers`; whether an empty list is a problem (it is taken as no one); a list that is not an array.

const roster = instance.system.roster;
const EXTRA = 'extra';
const extra = { ...roster[2]!, key: EXTRA, name: 'Extra One' };
const withExtra = { ...instance, system: { ...instance.system, roster: [...roster, extra] } } as typeof instance;
const { firstBoss } = instance.system;
const staffKey = instance.system.firstStaff[0]!;

const withMembers = (list: unknown, base: typeof instance = withExtra): typeof instance =>
  ({ ...base, system: { ...base.system, ...(list === undefined ? {} : { firstMembers: list }) } }) as typeof instance;
const about = (i: typeof instance) => instanceProblems(i).filter((p) => p.includes('firstMembers'));
const conduct = { version: 1, sections: [] };
const membersOfSeed = (i: typeof instance) => (instanceSeed(i, conduct).system as unknown as { firstMembers?: unknown }).firstMembers;

test('[holds] an instance with no firstMembers has no problem for it, and neither has one that lists a persona in neither list', () => {
  assert.deepEqual(instanceProblems(instance), []);
  assert.deepEqual(instanceProblems(withExtra), []);
  assert.deepEqual(about(withMembers(undefined)), []);
  assert.deepEqual(about(withMembers([EXTRA])), [], 'a roster persona that is neither the Boss nor on staff is a fine member');
  assert.deepEqual(instanceProblems(withMembers([EXTRA])), []);
});

test('a firstMembers key that is not in the roster is one problem naming firstMembers and the key', () => {
  const problems = about(withMembers([EXTRA, 'ghost']));
  assert.equal(problems.length, 1, problems.join('\n'));
  assert.ok(problems[0]!.includes('ghost'), problems[0]);
  assert.deepEqual(about(withMembers([EXTRA])), [], 'with the same list but the ghost, none');
});

test('a firstMembers key that is firstBoss is one problem naming firstMembers and the key', () => {
  const problems = about(withMembers([EXTRA, firstBoss]));
  assert.equal(problems.length, 1, problems.join('\n'));
  assert.ok(problems[0]!.includes(firstBoss), problems[0]);
});

test('a firstMembers key that is also in firstStaff is one problem naming firstMembers and the key', () => {
  const problems = about(withMembers([EXTRA, staffKey]));
  assert.equal(problems.length, 1, problems.join('\n'));
  assert.ok(problems[0]!.includes(staffKey), problems[0]);
});

test('a firstMembers key that appears twice is one problem naming firstMembers and the key', () => {
  const problems = about(withMembers([EXTRA, EXTRA]));
  assert.equal(problems.length, 1, problems.join('\n'));
  assert.ok(problems[0]!.includes(EXTRA), problems[0]);
});

test('each bad key is its own problem: a ghost, the Boss and a staff key together are three', () => {
  const problems = about(withMembers(['ghost', firstBoss, staffKey, EXTRA]));
  assert.equal(problems.length, 3, problems.join('\n'));
});

test('the seed\'s payload holds system.firstMembers: the instance\'s list, or []', () => {
  assert.deepEqual(membersOfSeed(withMembers([EXTRA])), [EXTRA]);
  assert.deepEqual(membersOfSeed(withMembers(undefined)), []);
  assert.deepEqual(membersOfSeed(instance), []);
});

test('[holds] the seed\'s payload keeps firstStaff and firstBoss as the instance gives them', () => {
  const { system } = instanceSeed(withMembers([EXTRA]), conduct);
  assert.deepEqual(system.firstStaff, [...instance.system.firstStaff]);
  assert.equal(system.firstBoss, firstBoss);
  assert.deepEqual(system.staff.map((s) => s.key), [...roster.map((p) => p.key), EXTRA]);
});
