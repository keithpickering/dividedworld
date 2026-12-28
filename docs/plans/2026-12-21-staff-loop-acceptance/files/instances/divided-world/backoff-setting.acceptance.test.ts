import { test } from 'node:test';
import assert from 'node:assert/strict';
import { settingsProblems } from '../../engine/rules/instance.ts';
import { instance } from './index.ts';

// The staff loop, Task 3 (docs/plans/2026-12-21-staff-loop-plan.md): `pool.backoff`, an object of exactly `keep`, above 0 and at most 1.
//
// A refusal and an acceptance are each one case: a refused value must be refused with the one problem the Spec names, and every case first asks that the setting is accepted at all,
// so that a refusal on a code that has never heard of `backoff` (which refuses it as an unknown field) is not what a case passes on.

const defaults = instance.settings;
type Settings = typeof instance.settings;

/** Divided World's settings with `pool.backoff` set to `value`, or left out when `value` is `absent`. */
const absent = Symbol('absent');
function withBackoff(value: unknown): Settings {
  const pool: Record<string, unknown> = { ...defaults.pool };
  if (value === absent) delete pool.backoff;
  else pool.backoff = value;
  return { ...defaults, pool } as unknown as Settings;
}
const about = (problems: string[]) => problems.filter((p) => p.includes('backoff'));
const accepted = () => assert.deepEqual(settingsProblems(withBackoff({ keep: 0.5 })), [], 'the precondition: { keep: 0.5 } is a setting the pool holds');
const refused = (value: unknown, what: string) => {
  accepted();
  const problems = settingsProblems(withBackoff(value));
  assert.equal(problems.length, 1, `${what}: ${problems.join('\n') || 'no problem'}`);
  assert.equal(about(problems).length, 1, `${what}: the problem names backoff: ${problems.join('\n')}`);
};

test('Divided World\'s own backoff keep is 0.5, and its settings have no problem', () => {
  assert.deepEqual((defaults.pool as { backoff?: unknown }).backoff, { keep: 0.5 });
  assert.deepEqual(settingsProblems(defaults), []);
});

test('backoff { keep: 0.5 } is no problem', () => {
  assert.deepEqual(settingsProblems(withBackoff({ keep: 0.5 })), []);
});

test('backoff { keep: 1 } is no problem', () => {
  assert.deepEqual(settingsProblems(withBackoff({ keep: 1 })), []);
});

test('backoff { keep: 0 } is one problem, naming backoff', () => {
  refused({ keep: 0 }, '{ keep: 0 }');
});

test('backoff { keep: 1.5 } is one problem, naming backoff', () => {
  refused({ keep: 1.5 }, '{ keep: 1.5 }');
});

test('backoff { keep: 0.5, more: 1 } is one problem, naming backoff', () => {
  refused({ keep: 0.5, more: 1 }, '{ keep: 0.5, more: 1 }');
});

test('a pool without backoff is one problem, naming backoff', () => {
  refused(absent, 'absent');
});

test('backoff of another shape is one problem, naming backoff: no keep, a negative keep, a keep that is not a number, a number, null', () => {
  for (const [value, what] of [[{}, '{}'], [{ keep: -0.1 }, '{ keep: -0.1 }'], [{ keep: '0.5' }, '{ keep: "0.5" }'], [{ keep: null }, '{ keep: null }'], [0.5, '0.5'], [null, 'null']] as const) {
    refused(value, what);
  }
});

test('a keep just above 0 and a keep just below 1 are no problem', () => {
  for (const keep of [0.001, 0.999]) assert.deepEqual(settingsProblems(withBackoff({ keep })), [], String(keep));
});
