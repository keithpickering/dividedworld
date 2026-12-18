import { test } from 'node:test';
import assert from 'node:assert/strict';
import { settingsProblems } from '../../engine/rules/instance.ts';
import { instance } from './index.ts';

const defaults = instance.settings;
type Settings = typeof instance.settings;

/** Divided World's settings with `pool.pitchesWeekly` set to `value`, or left out when `value` is `absent`. */
const absent = Symbol('absent');
function withPitches(value: unknown): Settings {
  const pool: Record<string, unknown> = { ...defaults.pool };
  if (value === absent) delete pool.pitchesWeekly;
  else pool.pitchesWeekly = value;
  return { ...defaults, pool } as unknown as Settings;
}
const about = (problems: string[]) => problems.filter((p) => p.includes('pitchesWeekly'));

test('Divided World\'s own pitchesWeekly is 2, and its settings have no problem', () => {
  assert.equal((defaults.pool as { pitchesWeekly?: number }).pitchesWeekly, 2);
  assert.deepEqual(settingsProblems(defaults), []);
  assert.deepEqual(settingsProblems(withPitches(2)), []);
});

test('pitchesWeekly of 0 is no problem', () => {
  assert.deepEqual(settingsProblems(withPitches(0)), []);
});

test('pitchesWeekly of 7 is no problem', () => {
  assert.deepEqual(settingsProblems(withPitches(7)), []);
});

test('[holds] pitchesWeekly of 8 is one problem, naming pitchesWeekly', () => {
  const problems = settingsProblems(withPitches(8));
  assert.equal(problems.length, 1, problems.join('\n'));
  assert.equal(about(problems).length, 1);
});

test('[holds] pitchesWeekly of -1 is one problem, naming pitchesWeekly', () => {
  const problems = settingsProblems(withPitches(-1));
  assert.equal(problems.length, 1, problems.join('\n'));
  assert.equal(about(problems).length, 1);
});

test('[holds] pitchesWeekly of 1.5 is one problem, naming pitchesWeekly', () => {
  const problems = settingsProblems(withPitches(1.5));
  assert.equal(problems.length, 1, problems.join('\n'));
  assert.equal(about(problems).length, 1);
});

test('a pool without pitchesWeekly is one problem, naming pitchesWeekly', () => {
  const problems = settingsProblems(withPitches(absent));
  assert.equal(problems.length, 1, problems.join('\n'));
  assert.equal(about(problems).length, 1);
});
