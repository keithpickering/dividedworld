/**
 * Acceptance (the group bars plan, Task 1): groupsProblems holds each group's bar words (its badge, else its name) to the
 * face, and Divided World's groups stand as they are.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { groupsProblems } from './groups.ts';
import type { Conferred, GroupsContent, Rung } from './groups.ts';
import { groups as dividedWorld } from '../../instances/divided-world/groups.ts';

const base: Rung[] = [
  { key: 'base', name: 'Base', color: '#777777', when: { kind: 'default' } },
  { key: 'crew', name: 'Crew', color: '#d4a017', when: { kind: 'staff' } },
];
const withLadder = (middle: readonly Rung[], conferred: readonly Conferred[] = []): GroupsContent => ({
  ladder: [base[0]!, ...middle, base[1]!],
  conferred,
});
const WIDE = 'W'.repeat(14);

test('[holds] a group whose badge fits and whose name does not fit is no problem: the name is not on the bar', () => {
  assert.deepEqual(groupsProblems(withLadder([{ key: 'wide', name: WIDE, badge: 'Regular', color: '#2f6fb0', when: { kind: 'posts', atLeast: 5 } }])), []);
});

test('[holds] a group whose badge is not a string is reported as on main and not measured', () => {
  const content = withLadder([{ key: 'odd', name: 'Odd', badge: 5 as unknown as string, color: '#2f6fb0', when: { kind: 'posts', atLeast: 5 } }]);
  const out = groupsProblems(content);
  assert.ok(out.some((p) => p.startsWith('group "odd" has a badge')), out.join('\n'));
  assert.ok(!out.some((p) => /lacks|pixels wide/.test(p)), out.join('\n'));
});

test('[holds] a group whose badge is empty is reported as on main and not measured', () => {
  const content = withLadder([{ key: 'blank', name: 'Blank', badge: '', color: '#2f6fb0', when: { kind: 'posts', atLeast: 5 } }]);
  const out = groupsProblems(content);
  assert.ok(out.some((p) => p.startsWith('group "blank" has a badge')), out.join('\n'));
  assert.ok(!out.some((p) => /lacks|pixels wide/.test(p)), out.join('\n'));
});

test("[holds] Divided World's groups have no problems", () => {
  assert.deepEqual(groupsProblems(dividedWorld), []);
});

test('a badge with a character the face lacks is a problem that starts with the group key', () => {
  const out = groupsProblems(withLadder([{ key: 'cafe', name: 'Cafes', badge: 'Café', color: '#2f6fb0', when: { kind: 'posts', atLeast: 5 } }]));
  assert.equal(out.length, 1, out.join('\n'));
  assert.ok(out[0]!.startsWith('group "cafe"'), out[0]);
  assert.match(out[0]!, /lacks/);
});

test('a badge too wide for the bar is a problem that starts with the group key', () => {
  const out = groupsProblems(withLadder([{ key: 'wide', name: 'Wides', badge: WIDE, color: '#2f6fb0', when: { kind: 'posts', atLeast: 5 } }]));
  assert.equal(out.length, 1, out.join('\n'));
  assert.ok(out[0]!.startsWith('group "wide"'), out[0]);
  assert.match(out[0]!, /pixels wide/);
});

test('with no badge the name is the bar words, and is held to the face', () => {
  const lacking = groupsProblems(withLadder([{ key: 'cafe', name: 'Café', color: '#2f6fb0', when: { kind: 'posts', atLeast: 5 } }]));
  assert.equal(lacking.length, 1, lacking.join('\n'));
  assert.ok(lacking[0]!.startsWith('group "cafe"'));
  assert.match(lacking[0]!, /lacks/);
  const wide = groupsProblems(withLadder([{ key: 'wide', name: WIDE, color: '#2f6fb0', when: { kind: 'posts', atLeast: 5 } }]));
  assert.equal(wide.length, 1, wide.join('\n'));
  assert.ok(wide[0]!.startsWith('group "wide"'));
  assert.match(wide[0]!, /pixels wide/);
});

test('the conferred groups are held to the face too', () => {
  const out = groupsProblems(withLadder([], [
    { key: 'trial', name: 'Trial', badge: 'Trial_Member', color: '#d2691e', stripe: true, tone: 'punishment' },
    { key: 'long', name: WIDE, color: '#d2691e', tone: 'favor' },
  ]));
  assert.equal(out.length, 2, out.join('\n'));
  assert.ok(out.some((p) => p.startsWith('group "trial"') && /lacks/.test(p)), out.join('\n'));
  assert.ok(out.some((p) => p.startsWith('group "long"') && /pixels wide/.test(p)), out.join('\n'));
});
