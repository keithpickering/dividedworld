import { test } from 'node:test';
import assert from 'node:assert/strict';
import { instanceProblems } from './instance.ts';
import { instance } from '../../instances/divided-world/index.ts';

// `system.firstMembers` (staff loop design, section 4): the check's own cases. Written through a cast so the file type-checks before the field exists.
const { roster, firstBoss, firstStaff } = instance.system;
const extra = { ...roster[2]!, key: 'extra', name: 'Extra One' };
const base = { ...instance, system: { ...instance.system, roster: [...roster, extra] } };
const problems = (list: unknown) =>
  instanceProblems({ ...base, system: { ...base.system, firstMembers: list } } as unknown as typeof instance).filter((p) => p.includes('firstMembers'));

test('a ghost key is a problem naming firstMembers and the key', () => {
  const p = problems(['ghost']);
  assert.equal(p.length, 1, p.join('\n'));
  assert.match(p[0]!, /ghost/);
});

test('the Boss, a staff key and a repeat are each a problem naming firstMembers', () => {
  assert.equal(problems([firstBoss]).length, 1);
  assert.equal(problems([firstStaff[0]]).length, 1);
  assert.equal(problems(['extra', 'extra']).length, 1);
});

test('a clean list is no problem', () => {
  assert.deepEqual(problems(['extra']), []);
});
