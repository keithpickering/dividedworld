import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CONDITION_KINDS, earnedGroup, groupsProblems } from './groups.ts';
import type { GroupsContent, Rung } from './groups.ts';

const ladder: readonly Rung[] = [
  { key: 'base', name: 'Base', color: '#777777', when: { kind: 'default' } },
  { key: 'posty', name: 'Posty', color: '#2f6fb0', when: { kind: 'posts', atLeast: 100 } },
  { key: 'old', name: 'Old', color: '#9c6b30', when: { kind: 'seasons', atLeast: 2 } },
  { key: 'crew', name: 'Crew', color: '#d4a017', when: { kind: 'staff' } },
];
const good: GroupsContent = { ladder, conferred: [{ key: 'trial', name: 'Trial', color: '#d2691e', stripe: true, tone: 'punishment' }] };

test('the earned group is the highest rung whose condition holds', () => {
  const table: [string, { posts: number; seasons: number; staff: boolean }, string][] = [
    ['no posts', { posts: 0, seasons: 0, staff: false }, 'base'],
    ['99 posts', { posts: 99, seasons: 0, staff: false }, 'base'],
    ['100 posts', { posts: 100, seasons: 0, staff: false }, 'posty'],
    ['5 posts and 2 seasons', { posts: 5, seasons: 2, staff: false }, 'old'],
    ['100 posts and 2 seasons: the higher rung wins', { posts: 100, seasons: 2, staff: false }, 'old'],
    ['staff with no posts', { posts: 0, seasons: 0, staff: true }, 'crew'],
  ];
  for (const [name, facts, want] of table) assert.equal(earnedGroup(ladder, facts), want, name);
});

test('the condition kinds are the four SQL has a case for', () => {
  assert.deepEqual([...CONDITION_KINDS], ['default', 'posts', 'seasons', 'staff']);
});

test('whole content has no problems', () => assert.deepEqual(groupsProblems(good), []));

test('a badge of 1 to 32 characters, or none, is whole', () => {
  // 32 characters are never narrower than 140 pixels on the gel and flat bars, so the length bound is read apart from the fit.
  assert.deepEqual(groupsProblems({ ...good, ladder: [{ ...ladder[0]!, badge: 'I'.repeat(30) }, ...ladder.slice(1)] }), []);
  assert.ok(groupsProblems({ ...good, ladder: [{ ...ladder[0]!, badge: 'I'.repeat(32) }, ...ladder.slice(1)] }).every((p) => !/is 1 to 32 characters/.test(p)));
  assert.deepEqual(groupsProblems({ ...good, ladder: [{ ...ladder[0]!, badge: 'x' }, ...ladder.slice(1)] }), []);
});

test('each poison is named in words', () => {
  const [base, posty, old, crew] = ladder;
  const poisons: [string, GroupsContent, RegExp][] = [
    ['no default rung', { ...good, ladder: [posty!, old!, crew!] }, /default/],
    ['default not first', { ...good, ladder: [posty!, base!, old!, crew!] }, /default.*first/],
    ['two staff rungs', { ...good, ladder: [base!, crew!, { ...crew!, key: 'crew2' }] }, /2 staff rungs/],
    ['staff not last', { ...good, ladder: [base!, crew!, posty!] }, /staff.*last/],
    ['a duplicate key', { ...good, conferred: [{ key: 'old', name: 'X', color: '#111111', tone: 'favor' }] }, /key "old".*twice/],
    ['a short color', { ...good, ladder: [{ ...base!, color: '#fff' }, posty!, old!, crew!] }, /color.*#fff/],
    ['a 33-character name', { ...good, ladder: [{ ...base!, name: 'x'.repeat(33) }, posty!, old!, crew!] }, /name of 33 characters/],
    ['a 33-character badge', { ...good, ladder: [{ ...base!, badge: 'x'.repeat(33) }, posty!, old!, crew!] }, /group "base" has a badge of 33 characters/],
    ['an empty badge', { ...good, conferred: [{ key: 'trial', name: 'Trial', badge: '', color: '#d2691e', tone: 'punishment' }] }, /group "trial" has a badge of 0 characters/],
    ['an unknown condition kind', { ...good, ladder: [base!, { ...posty!, when: { kind: 'sparkly' } as never }, old!, crew!] }, /condition kind "sparkly"/],
    ['a fractional atLeast', { ...good, ladder: [base!, { ...posty!, when: { kind: 'posts', atLeast: 1.5 } }, old!, crew!] }, /atLeast 1.5/],
    ['an empty ladder', { ...good, ladder: [] }, /0 default rungs/],
    ['a bad name on a conferred group', { ...good, conferred: [{ key: 'trial', name: '', color: '#d2691e', tone: 'punishment' }] }, /group "trial" has a name of 0 characters/],
    ['an empty key', { ...good, conferred: [{ key: '', name: 'Blank', color: '#d2691e', tone: 'favor' }] }, /empty key/],
    ['a tone outside the two', { ...good, conferred: [{ key: 'odd', name: 'Odd', color: '#d2691e', tone: 'reward' } as never] }, /tone "reward"/],
    ['a missing when', { ...good, ladder: [base!, { ...posty!, when: undefined } as never, old!, crew!] }, /rung "posty" has no condition/],
    ['a zero atLeast', { ...good, ladder: [base!, { ...posty!, when: { kind: 'posts', atLeast: 0 } }, old!, crew!] }, /atLeast/],
  ];
  for (const [name, content, re] of poisons) assert.match(groupsProblems(content).join('\n'), re, name);
});

test('earnedGroup refuses a rung whose kind it has no case for, naming it', () => {
  const odd = [ladder[0]!, { ...ladder[1]!, when: { kind: 'sparkly' } as never }];
  assert.throws(() => earnedGroup(odd, { posts: 0, seasons: 0, staff: false }), /sparkly/);
});

const withBase = (over: Record<string, unknown>): GroupsContent => ({ ...good, ladder: [{ ...ladder[0]!, ...over } as Rung, ...ladder.slice(1)] });

test('the bar fit: the badge is measured, else the name', () => {
  assert.match(groupsProblems(withBase({ name: 'Base', badge: 'Café' })).join('\n'), /^group "base".*lacks/);
  assert.match(groupsProblems(withBase({ name: 'Base', badge: 'W'.repeat(14) })).join('\n'), /^group "base".*pixels wide/);
  assert.match(groupsProblems(withBase({ name: 'W'.repeat(14) })).join('\n'), /^group "base".*pixels wide/);
  assert.match(groupsProblems({ ...good, conferred: [{ key: 'trial', name: 'Trial_', color: '#d2691e', tone: 'punishment' }] }).join('\n'), /group "trial".*lacks/);
});

test('the bar problem names what was measured', () => {
  const badge = groupsProblems(withBase({ name: 'Base', badge: 'W'.repeat(14) }));
  assert.deepEqual(badge, ['group "base": its badge is 83 art pixels wide; the bar has room for 66']);
  const name = groupsProblems(withBase({ name: 'W'.repeat(14) }));
  assert.deepEqual(name, ['group "base": its name (it has no badge) is 83 art pixels wide; the bar has room for 66']);
});

test('a fitting badge excuses a name that would not fit', () => {
  assert.deepEqual(groupsProblems(withBase({ name: 'W'.repeat(20), badge: 'Base' })), []);
});

test('a bad badge is not measured; main\'s problem stands alone', () => {
  for (const badge of ['', 7]) {
    const p = groupsProblems(withBase({ badge }));
    assert.equal(p.length, 1, String(badge));
    assert.match(p[0]!, /group "base" has a badge of/);
  }
});

test('no badge and a bad name is not measured; main\'s name problem stands alone', () => {
  for (const name of ['', 5]) {
    const p = groupsProblems(withBase({ name }));
    assert.equal(p.length, 1, String(name));
    assert.match(p[0]!, /group "base" has a name of 0 characters/);
  }
});

test('one group\'s several problems are several sentences', () => {
  const p = groupsProblems(withBase({ color: '#fff', badge: 'Café' }));
  assert.equal(p.length, 2);
  assert.ok(p.every((s) => s.startsWith('group "base"')));
});

test('a group whose words fit the pixel bar but not the gel and flat bars is a problem, once', () => {
  const [base, ...rest] = ladder;
  const fifteen = 'O'.repeat(15);
  const withBase = (g: Rung): GroupsContent => ({ ...good, ladder: [g, ...rest] });
  assert.deepEqual(groupsProblems(withBase({ ...base!, badge: 'O'.repeat(14) + 'E' })), []);
  const one = groupsProblems(withBase({ ...base!, badge: fifteen }));
  assert.equal(one.length, 1);
  assert.match(one[0]!, /^group "base"/);
  assert.match(one[0]!, /gel and flat/);
  assert.doesNotMatch(one[0]!, /lacks/);
  const byName = groupsProblems(withBase({ ...base!, name: fifteen }));
  assert.equal(byName.length, 1);
  assert.match(byName[0]!, /gel and flat/);
  assert.deepEqual(groupsProblems(withBase({ ...base!, badge: 'Regular', name: fifteen })), []);
  const pixel = groupsProblems(withBase({ ...base!, badge: 'W'.repeat(14) }));
  assert.equal(pixel.length, 1);
  assert.match(pixel[0]!, /pixels wide/);
  assert.doesNotMatch(pixel[0]!, /gel and flat/);
  const conf = groupsProblems({ ...good, conferred: [{ key: 'trial', name: 'Trial', badge: fifteen, color: '#d2691e', tone: 'punishment' }] });
  assert.equal(conf.length, 1);
  assert.match(conf[0]!, /^group "trial"/);
  assert.match(conf[0]!, /gel and flat/);
});
