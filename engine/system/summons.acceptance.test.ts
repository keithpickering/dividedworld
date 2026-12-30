/**
 * Acceptance (the summoned staff plan, Task 2): when a summons falls due, what a pace may be, and the job that looks for one.
 */
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { JOBS } from '../rules/jobs.ts';
import { DEFAULT_PACE, FAILED_WAIT_MS, dueAt, dueThreads, paceProblem, type Pace } from './summons.ts';
import type { AwakeSession, OpenThread } from './turns.ts';

const MIN = 60_000;
const NOW = Date.parse('2026-12-29T12:00:00.000Z');
const iso = (ms: number): string => new Date(ms).toISOString();
const acts = Array.from({ length: 200 }, (_, i) => `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`);
const waitOf = (act: string, pace: Pace, staff = 'ontopic'): number => dueAt({ staff, act, at: NOW, onlineSince: NOW - 60 * MIN, pace }) - NOW;

describe('the constants', () => {
  test('the default pace is one to four minutes', () => {
    assert.deepEqual(DEFAULT_PACE, { least: 1, most: 4 });
  });
  test('a failed attempt waits five minutes', () => {
    assert.equal(FAILED_WAIT_MS, 5 * MIN);
  });
});

describe('dueAt', () => {
  test('lies from least to most minutes after the summons', () => {
    for (const act of acts) {
      const wait = waitOf(act, { least: 1, most: 4 });
      assert.ok(wait >= MIN && wait <= 4 * MIN, `${wait} ms for ${act}`);
    }
  });
  test('counts from when the persona came online where that is later', () => {
    for (const act of acts.slice(0, 20)) {
      const wait = dueAt({ staff: 'ontopic', act, at: NOW - 30 * MIN, onlineSince: NOW, pace: { least: 1, most: 4 } }) - NOW;
      assert.ok(wait >= MIN && wait <= 4 * MIN, `${wait} ms for ${act}`);
    }
  });
  test('gives the same input the same time', () => {
    for (const act of acts.slice(0, 20)) assert.equal(waitOf(act, { least: 1, most: 10 }), waitOf(act, { least: 1, most: 10 }));
  });
  test('spreads the waits across the range', () => {
    const waits = acts.map((act) => waitOf(act, { least: 1, most: 4 }));
    assert.ok(Math.min(...waits) <= 2 * MIN, 'no wait near the least');
    assert.ok(Math.max(...waits) >= 3 * MIN, 'no wait near the most');
  });
  test('two personas with one pace differ', () => {
    const pace = { least: 0, most: 30 };
    assert.ok(acts.some((act) => waitOf(act, pace, 'ontopic') !== waitOf(act, pace, 'coolguy')));
  });
  test('with least equal to most the wait is exactly that', () => {
    for (const n of [0, 2, 30]) {
      for (const act of acts.slice(0, 20)) assert.equal(waitOf(act, { least: n, most: n }), n * MIN);
    }
  });
});

const two: Pace = { least: 2, most: 2 };
const paceOf = (): Pace => two;
const session = (staff: string, startedAgo: number, id = 1): AwakeSession =>
  ({ staff, session: id, spent: 0, spentByThread: {}, startsAt: iso(NOW - startedAgo), endsAt: iso(NOW + 30 * MIN) }) as unknown as AwakeSession;
const open = (staff: string, thread: string, agos: readonly number[], more: Record<string, unknown> = {}): OpenThread =>
  ({ staff, thread, heat: 0, replies: agos.map((ago, i) => ({ act: `${thread}-${i}`, author: `a-${i}`, at: iso(NOW - ago) })), ...more }) as unknown as OpenThread;

describe('dueThreads', () => {
  const sessions = [session('ontopic', 60 * MIN)];

  test('keeps a thread with a reply due, whole', () => {
    const thread = open('ontopic', 't1', [3 * MIN, 30_000]);
    assert.deepEqual(dueThreads([thread], sessions, paceOf, NOW), [thread]);
  });
  test('drops a thread whose replies are all still to come', () => {
    assert.deepEqual(dueThreads([open('ontopic', 't1', [MIN, 30_000])], sessions, paceOf, NOW), []);
  });
  test('drops a thread whose persona has no session', () => {
    const mine = open('ontopic', 't1', [10 * MIN]);
    assert.deepEqual(dueThreads([open('coolguy', 't2', [10 * MIN]), mine], sessions, paceOf, NOW), [mine]);
  });
  test('waits out a failed attempt', () => {
    const recent = open('ontopic', 't1', [20 * MIN], { failedAt: iso(NOW - MIN) });
    const nearly = open('ontopic', 't2', [20 * MIN], { failedAt: iso(NOW - 5 * MIN + 1000) });
    const done = open('ontopic', 't3', [20 * MIN], { failedAt: iso(NOW - 5 * MIN) });
    const long = open('ontopic', 't4', [20 * MIN], { failedAt: iso(NOW - 6 * MIN) });
    const none = open('ontopic', 't5', [20 * MIN], { failedAt: null });
    assert.deepEqual(dueThreads([recent, nearly, done, long, none], sessions, paceOf, NOW), [done, long, none]);
  });
  test('keeps the order it was given', () => {
    const list = ['t3', 't1', 't2'].map((id) => open('ontopic', id, [10 * MIN]));
    assert.deepEqual(dueThreads(list, sessions, paceOf, NOW), list);
  });
  test('counts a wait from when the persona came online', () => {
    const thread = open('ontopic', 't1', [20 * MIN]);
    assert.deepEqual(dueThreads([thread], [session('ontopic', MIN)], paceOf, NOW), []);
    assert.deepEqual(dueThreads([thread], [session('ontopic', 3 * MIN)], paceOf, NOW), [thread]);
  });
  test('takes the earlier of two sessions', () => {
    const thread = open('ontopic', 't1', [20 * MIN]);
    const early = session('ontopic', 10 * MIN, 1);
    const late = session('ontopic', MIN, 2);
    assert.deepEqual(dueThreads([thread], [late, early], paceOf, NOW), [thread]);
    assert.deepEqual(dueThreads([thread], [early, late], paceOf, NOW), [thread]);
  });
  test('asks each persona its own pace', () => {
    const slow = open('quality-control', 't1', [3 * MIN]);
    const quick = open('ontopic', 't2', [3 * MIN]);
    const both = [session('ontopic', 60 * MIN, 1), session('quality-control', 60 * MIN, 2)];
    const own = (staff: string): Pace => (staff === 'ontopic' ? two : { least: 8, most: 8 });
    assert.deepEqual(dueThreads([slow, quick], both, own, NOW), [quick]);
  });
});

describe('paceProblem', () => {
  test('allows whole numbers from 0 to 30 with least not above most', () => {
    for (const pace of [{ least: 0, most: 0 }, { least: 1, most: 4 }, { least: 30, most: 30 }, { least: 0, most: 30 }]) assert.equal(paceProblem(pace), null, JSON.stringify(pace));
  });
  const wrong: readonly (readonly [string, unknown])[] = [
    ['a missing least', { most: 4 }],
    ['a missing most', { least: 1 }],
    ['a field it does not know', { least: 1, most: 4, mean: 2 }],
    ['a fraction', { least: 1.5, most: 4 }],
    ['a negative', { least: -1, most: 4 }],
    ['a least above the most', { least: 5, most: 4 }],
    ['a most above 30', { least: 1, most: 31 }],
    ['no object at all', null],
  ];
  for (const [what, pace] of wrong) {
    test(`says what is wrong with ${what}`, () => {
      const said = paceProblem(pace);
      assert.ok(typeof said === 'string' && said.trim().length > 0, `answered ${JSON.stringify(said)}`);
    });
  }
});

describe('JOBS', () => {
  test('holds the summons job, in name order', () => {
    const job = JOBS.find((j) => (j.name as string) === 'kayfabb-summons');
    assert.ok(job, 'there is no kayfabb-summons job');
    assert.equal(job.fn as string, 'summons');
    const names = JOBS.map((j) => j.name as string);
    assert.deepEqual(names, [...names].sort());
  });
});
