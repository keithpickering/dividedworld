/**
 * Acceptance, Task 16: the edit (docs/plans/2026-12-21-effects-deck-plan.md).
 * The arithmetic of laying the takes end to end, ducking the music under silences, and saying how short a track is.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { duckSpans, formatLength, shortfall, timeline } from './edit-plan.mjs';

const near = (a: number, b: number, msg: string) => assert.ok(Math.abs(a - b) < 1e-9, `${msg}: ${a} is not ${b}`);

test('timeline: [{ id, start, length }] in the sheet\'s order, length = frames / fps, each start the sum of the lengths before it', () => {
  const sheet = [{ id: 'whoops' }, { id: 'adflock' }, { id: 'pile-up', cards: [] }, { id: 'end' }];
  const takes = { whoops: { frames: 600, fps: 60 }, adflock: { frames: 1500, fps: 60 }, 'pile-up': { frames: 90, fps: 30 }, end: { frames: 120, fps: 60 } };
  const out = timeline(sheet, takes);
  assert.deepEqual(out.map((s: any) => s.id), ['whoops', 'adflock', 'pile-up', 'end']);
  const lengths = [10, 25, 3, 2], starts = [0, 10, 35, 38];
  out.forEach((s: any, i: number) => { near(s.length, lengths[i]!, `${s.id} length`); near(s.start, starts[i]!, `${s.id} start`); });
});

test('timeline: the sheet\'s order decides, not the takes\'', () => {
  const out = timeline([{ id: 'b' }, { id: 'a' }], { a: { frames: 60, fps: 60 }, b: { frames: 120, fps: 60 } });
  assert.deepEqual(out.map((s: any) => [s.id, s.start, s.length]), [['b', 0, 2], ['a', 2, 1]]);
});

test('timeline: a segment of the sheet with no take throws, naming the id', () => {
  assert.throws(() => timeline([{ id: 'whoops' }, { id: 'missing-take' }], { whoops: { frames: 60, fps: 60 } }), (e: unknown) => e instanceof Error && e.message.includes('missing-take'));
});

test('duckSpans: the sounding spans between and around the silences', () => {
  assert.deepEqual(duckSpans([{ start: 2, end: 3 }, { start: 5, end: 6 }], 10), [{ start: 0, end: 2 }, { start: 3, end: 5 }, { start: 6, end: 10 }]);
});

test('duckSpans: a silence from 0 leaves no span before it, a silence to length none after it', () => {
  assert.deepEqual(duckSpans([{ start: 0, end: 2 }, { start: 4, end: 10 }], 10), [{ start: 2, end: 4 }]);
});

test('duckSpans: no silence at all gives the whole length', () => {
  assert.deepEqual(duckSpans([], 7.5), [{ start: 0, end: 7.5 }]);
});

test('duckSpans: spans of zero length are left out', () => {
  assert.deepEqual(duckSpans([{ start: 1, end: 2 }, { start: 2, end: 4 }], 6), [{ start: 0, end: 1 }, { start: 4, end: 6 }]);
  assert.deepEqual(duckSpans([{ start: 0, end: 10 }], 10), []);
});

test('formatLength: m:ss.ff with hundredths rounded', () => {
  assert.equal(formatLength(221.15), '3:41.15');
  assert.equal(formatLength(182.4), '3:02.40');
  assert.equal(formatLength(59.999), '1:00.00');
  assert.equal(formatLength(0), '0:00.00');
  assert.equal(formatLength(61.004), '1:01.00');
});

test('shortfall: null when music >= deck, otherwise the message', () => {
  assert.equal(shortfall(221.15, 221.15), null);
  assert.equal(shortfall(300, 221.15), null);
  assert.equal(shortfall(182.4, 221.15), 'the track is 3:02.40 and the deck is 3:41.15: 38.75 s short');
});
