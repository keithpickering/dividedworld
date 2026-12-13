/**
 * Acceptance (the bar styles plan, Task 1): groupsProblems also holds each group's bar words (its badge, else its name) to the
 * gel and flat bars' room, after the pixel face has passed them, and reports what it reported before.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { groupsProblems } from './groups.ts';
import type { Conferred, GroupsContent, Rung } from './groups.ts';

const base: Rung[] = [
  { key: 'base', name: 'Base', color: '#777777', when: { kind: 'default' } },
  { key: 'crew', name: 'Crew', color: '#d4a017', when: { kind: 'staff' } },
];
const withLadder = (middle: readonly Rung[], conferred: readonly Conferred[] = []): GroupsContent => ({
  ladder: [base[0]!, ...middle, base[1]!],
  conferred,
});
const rung = (key: string, words: { name: string; badge?: string }): Rung => ({ key, ...words, color: '#2f6fb0', when: { kind: 'posts', atLeast: 5 } });
const FIFTEEN = 'O'.repeat(15);
const FITS_140 = 'O'.repeat(14) + 'E';
const WIDE = 'W'.repeat(14);

test('[holds] a badge that fits both bars is no problem', () => {
  assert.deepEqual(groupsProblems(withLadder([rung('reg', { name: 'Regulars', badge: 'Regular' })])), []);
});

test('[holds] a badge of 140 wide, the most the gel and flat bars have room for, is no problem', () => {
  assert.deepEqual(groupsProblems(withLadder([rung('edge', { name: 'Edges', badge: FITS_140 })])), []);
});

test('[holds] a badge that fits and a name that does not is no problem: the name is not on the bar', () => {
  assert.deepEqual(groupsProblems(withLadder([rung('reg', { name: FIFTEEN, badge: 'Regular' })])), []);
});

test('[holds] a badge the pixel face finds too wide is one problem, the pixel face\'s, and not also measured for the gel and flat bars', () => {
  const out = groupsProblems(withLadder([rung('wide', { name: 'Wides', badge: WIDE })]));
  assert.equal(out.length, 1, out.join('\n'));
  assert.ok(out[0]!.startsWith('group "wide"'), out[0]);
  assert.match(out[0]!, /pixels wide/);
  assert.doesNotMatch(out[0]!, /gel and flat/);
});

test('[holds] a badge with a character the face lacks is one problem, the pixel face\'s, and not also measured', () => {
  const out = groupsProblems(withLadder([rung('cafe', { name: 'Cafes', badge: 'Café' })]));
  assert.equal(out.length, 1, out.join('\n'));
  assert.match(out[0]!, /lacks/);
  assert.doesNotMatch(out[0]!, /gel and flat/);
});

test('[holds] a badge that is not a string, or is empty, is reported as on main and not measured', () => {
  const odd = groupsProblems(withLadder([rung('odd', { name: 'Odd', badge: 5 as unknown as string })]));
  assert.ok(odd.some((p) => p.startsWith('group "odd" has a badge')), odd.join('\n'));
  assert.ok(!odd.some((p) => /gel and flat/.test(p)), odd.join('\n'));
  const blank = groupsProblems(withLadder([rung('blank', { name: 'Blank', badge: '' })]));
  assert.ok(blank.some((p) => p.startsWith('group "blank" has a badge')), blank.join('\n'));
  assert.ok(!blank.some((p) => /gel and flat/.test(p)), blank.join('\n'));
});

test('a badge the pixel face has room for but the gel and flat bars do not is one problem that starts with the group key', () => {
  const out = groupsProblems(withLadder([rung('long', { name: 'Longs', badge: FIFTEEN })]));
  assert.equal(out.length, 1, out.join('\n'));
  assert.ok(out[0]!.startsWith('group "long"'), out[0]);
  assert.match(out[0]!, /gel and flat/);
  assert.doesNotMatch(out[0]!, /lacks/);
});

test('with no badge the name is the bar words, and is held to the gel and flat bars', () => {
  const out = groupsProblems(withLadder([rung('long', { name: FIFTEEN })]));
  assert.equal(out.length, 1, out.join('\n'));
  assert.ok(out[0]!.startsWith('group "long"'), out[0]);
  assert.match(out[0]!, /gel and flat/);
  assert.doesNotMatch(out[0]!, /lacks/);
});

test('a conferred group is held to the gel and flat bars too', () => {
  const out = groupsProblems(withLadder([], [{ key: 'doomed', name: 'Doomed', badge: FIFTEEN, color: '#d2691e', stripe: true, tone: 'punishment' }]));
  assert.equal(out.length, 1, out.join('\n'));
  assert.ok(out[0]!.startsWith('group "doomed"'), out[0]);
  assert.match(out[0]!, /gel and flat/);
});

test('each group that is too wide is its own problem, named by its key', () => {
  const out = groupsProblems(withLadder([rung('one', { name: 'Ones', badge: FIFTEEN }), rung('two', { name: FIFTEEN })], [{ key: 'three', name: 'Threes', badge: FIFTEEN, color: '#d2691e', tone: 'favor' }]));
  assert.equal(out.length, 3, out.join('\n'));
  for (const key of ['one', 'two', 'three']) assert.ok(out.some((p) => p.startsWith(`group "${key}"`) && /gel and flat/.test(p)), out.join('\n'));
});
