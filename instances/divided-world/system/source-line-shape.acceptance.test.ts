// The instance's template holds its shape (docs/plans/2026-12-21-pitch-source-links-plan.md, Task 3; boundary engine/system/chatter.ts,
// engine/rules/instance.ts, instances/divided-world/index.ts): `instanceProblems` says nothing of `system.pitchSourceLine` when it is
// left out, and a problem that names it when it is not a string of one line, at most 80 characters, holding `{url}` once and no other
// `{...}` token. It lives under instances/ because the engine imports no instance; the rest of the task is
// engine/system/chatter-source-line.acceptance.test.ts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { instanceProblems } from '../../../engine/rules/instance.ts';
import { instance as dividedWorld } from '../index.ts';

const withLine = (line: unknown) => ({ ...dividedWorld, system: { ...dividedWorld.system, pitchSourceLine: line } }) as unknown as typeof dividedWorld;
const named = (problems: string[]) => problems.filter((p) => p.includes('system.pitchSourceLine'));

test('[holds] instanceProblems: a template of one line, at most 80 characters, with {url} once and no other {...} token, is no problem', () => {
  for (const ok of ['Source: {url}', '{url}', 'Link: {url} (outside the game)', 'x'.repeat(75) + '{url}', '{url} is the source', 'Source: {url}.']) {
    assert.deepEqual(named(instanceProblems(withLine(ok))), [], ok);
  }
});

test('instanceProblems: any other template is a problem that names system.pitchSourceLine', () => {
  for (const [what, bad] of [
    ['a number', 5], ['null', null], ['an object', { line: 'Source: {url}' }], ['a list', ['Source: {url}']], ['true', true],
    ['an empty string', ''], ['no {url}', 'Source:'], ['{url} twice', '{url} and {url}'], ['another token', 'Source: {url} {board}'], ['only another token', 'Source: {link}'],
    ['two lines', 'Source:\n{url}'], ['a carriage return', 'Source:\r{url}'], ['81 characters', 'x'.repeat(76) + '{url}'], ['a long one', 'x'.repeat(200) + '{url}'],
  ] as const) {
    const problems = named(instanceProblems(withLine(bad)));
    assert.ok(problems.length >= 1, `${what}: no problem named system.pitchSourceLine`);
  }
});

test('[holds] instanceProblems: an instance without the template has no problem for it', () => {
  const { pitchSourceLine: _none, ...system } = dividedWorld.system as typeof dividedWorld.system & { pitchSourceLine?: string };
  const without = { ...dividedWorld, system } as typeof dividedWorld;
  assert.deepEqual(named(instanceProblems(without)), []);
  assert.deepEqual(named(instanceProblems(withLine(undefined))), []);
  assert.deepEqual(instanceProblems(without), [], 'and Divided World with no template has no problem at all');
});
