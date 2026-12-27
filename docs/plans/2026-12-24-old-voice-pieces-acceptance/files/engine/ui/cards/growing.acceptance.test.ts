/**
 * Acceptance tests for Task 5 of the old voice in pieces: what a play shows while its words are still coming
 * (docs/plans/2026-12-24-old-voice-pieces-plan.md). Written from the Spec before the code; laid in unchanged by the build.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Tail } from '../data/api.ts';
import { resolveWritten } from './written.ts';

const waiting = (play: string, version: string, text: string | null): Tail => ({ post: 'p', play, version, text, failed: false, waiting: true, createdAt: null });
const done = (play: string, version: string, text: string): Tail => ({ post: 'p', play, version, text, failed: false, waiting: false, createdAt: '2026-12-24T12:00:00Z' });
const read = (rows: readonly Tail[], versions: readonly string[], drawn: string, mode: 'current' | 'version') => Object.fromEntries(resolveWritten(rows, versions, drawn, mode));

test('current: a waiting row with words is those words, still waiting', () => {
  assert.deepEqual(read([waiting('a', 'v1', 'one two')], ['v1'], 'v1', 'current'), { a: { text: 'one two', waiting: true } });
  assert.deepEqual(read([done('a', 'v1', 'old'), waiting('a', 'v2', 'one two'), done('b', 'v2', 'bee')], ['v1', 'v2'], 'v2', 'current'), { a: { text: 'one two', waiting: true }, b: { text: 'bee' } });
});

test('[holds] current: a waiting row with no words is waiting alone', () => {
  assert.deepEqual(read([waiting('a', 'v1', null)], ['v1'], 'v1', 'current'), { a: { waiting: true } });
});

test('[holds] current: a finished row is its text, with no waiting key', () => {
  const a = resolveWritten([done('a', 'v1', 'one two')], ['v1'], 'v1', 'current').get('a')!;
  assert.deepEqual(a, { text: 'one two' });
  assert.equal('waiting' in a, false);
});

test('version: a waiting row gives no entry, whatever its text', () => {
  assert.deepEqual(read([waiting('a', 'v1', null), waiting('b', 'v1', 'one two'), done('c', 'v1', 'sea')], ['v1'], 'v1', 'version'), { c: { text: 'sea' } });
});
