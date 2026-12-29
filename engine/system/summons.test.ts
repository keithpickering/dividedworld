import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dueAt, dueThreads, paceProblem, DEFAULT_PACE } from './summons.ts';
import type { AwakeSession, OpenThread } from './turns.ts';

const MIN = 60_000;
const NOW = Date.parse('2026-12-29T12:00:00.000Z');
const iso = (ms: number): string => new Date(ms).toISOString();
const pace = { least: 2, most: 2 };
const session = (startsAt: string): AwakeSession => ({ staff: 'a', session: 1, spent: 0, spentByThread: {}, startsAt, endsAt: iso(NOW + 30 * MIN), overtimeLeft: 30 });
const thread = (ats: readonly string[], failedAt?: string): OpenThread => ({ staff: 'a', thread: 't', heat: 0, replies: ats.map((at, i) => ({ act: `r${i}`, author: 'x', at })), ...(failedAt === undefined ? {} : { failedAt }) });

test('a time that is not one neither throws nor strands a thread', () => {
  // A reply's time that cannot be read counts from when the persona came online.
  assert.deepEqual(dueThreads([thread(['nonsense'])], [session(iso(NOW - 3 * MIN))], () => pace, NOW).length, 1);
  assert.deepEqual(dueThreads([thread(['nonsense'])], [session(iso(NOW - MIN))], () => pace, NOW).length, 0);
  // A visit's start that cannot be read leaves the reply's own time.
  assert.equal(dueThreads([thread([iso(NOW - 3 * MIN)])], [session('nonsense')], () => pace, NOW).length, 1);
  // With neither, the reply is due at once rather than never.
  assert.equal(dueThreads([thread(['nonsense'])], [session('nonsense')], () => pace, NOW).length, 1);
  // A failed attempt whose time cannot be read is waited out already.
  assert.equal(dueThreads([thread([iso(NOW - 3 * MIN)], 'nonsense')], [session(iso(NOW - 30 * MIN))], () => pace, NOW).length, 1);
  assert.equal(dueAt({ staff: 'a', act: 'r', at: Number.NaN, onlineSince: NOW, pace }), NOW + 2 * MIN);
});

test('a thread with one reply due and one to come is kept whole', () => {
  const t = thread([iso(NOW - 10 * MIN), iso(NOW)]);
  assert.deepEqual(dueThreads([t], [session(iso(NOW - 30 * MIN))], () => pace, NOW), [t]);
});

test('paceProblem refuses a string and a list, and takes the default', () => {
  assert.equal(paceProblem(DEFAULT_PACE), null);
  assert.ok(paceProblem('quick'));
  assert.ok(paceProblem([1, 4]));
  assert.ok(paceProblem({ least: '1', most: 4 }));
});
