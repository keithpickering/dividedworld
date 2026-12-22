// Divided World's line (docs/plans/2026-12-21-pitch-source-links-plan.md, Task 6; boundary instances/divided-world/index.ts,
// engine/rules/instance.ts): the instance gives the template a pitched thread's opening post ends with, and is still whole.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { instance } from '../index.ts';
import { instanceProblems } from '../../../engine/rules/instance.ts';

test('Divided World\'s pitchSourceLine is "Source: {url}"', () => {
  assert.equal(instance.system.pitchSourceLine, 'Source: {url}');
});

test('[holds] the instance has no problem', () => {
  assert.deepEqual(instanceProblems(instance), []);
});
