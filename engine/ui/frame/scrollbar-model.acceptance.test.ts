/**
 * Acceptance (the board window plan, Task 2): `thumb`, `scrollAt`, `step` and `trackSide`, the drawn scrollbar's
 * arithmetic. It holds the constants, every row of both tables, the stated rules, every error and the round-trip
 * invariant.
 * Run under node's own runner: `node --experimental-strip-types --test <this file>`.
 */
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { LINE, MIN_THUMB, REPEAT_DELAY_MS, REPEAT_EVERY_MS, scrollAt, step, thumb, trackSide } from './scrollbar-model.ts';
import type { Bar } from './scrollbar-model.ts';

const bar: Bar = { track: 1000, view: 1200, content: 6000, scroll: 0, page: 1000 };

describe('constants', () => {
  test('MIN_THUMB is 16', () => assert.equal(MIN_THUMB, 16));
  test('LINE is 40', () => assert.equal(LINE, 40));
  test('REPEAT_DELAY_MS is 250', () => assert.equal(REPEAT_DELAY_MS, 250));
  test('REPEAT_EVERY_MS is 50', () => assert.equal(REPEAT_EVERY_MS, 50));
});

describe('thumb, the table', () => {
  const rows: ReadonlyArray<readonly [Bar, { length: number; offset: number } | null]> = [
    [{ ...bar, scroll: 0 }, { length: 200, offset: 0 }],
    [{ ...bar, scroll: 2400 }, { length: 200, offset: 400 }],
    [{ ...bar, scroll: 4800 }, { length: 200, offset: 800 }],
    [{ ...bar, scroll: 9999 }, { length: 200, offset: 800 }],
    [{ ...bar, content: 1200, scroll: 0 }, null],
    [{ ...bar, content: 800, scroll: 0 }, null],
    [{ ...bar, content: 600000, scroll: 598800 }, { length: 16, offset: 984 }],
    [{ ...bar, track: 12, scroll: 0 }, null],
    [{ ...bar, content: 1250, scroll: 50 }, { length: 960, offset: 40 }],
  ];
  rows.forEach(([b, want], i) => {
    test(`row ${i + 1}: track ${b.track}, content ${b.content}, scroll ${b.scroll}`, () => assert.deepEqual(thumb(b), want));
  });
});

describe('thumb, the rules', () => {
  test('track of exactly MIN_THUMB has a thumb that fills it', () => {
    assert.deepEqual(thumb({ ...bar, track: 16 }), { length: 16, offset: 0 });
  });
  test('track just under MIN_THUMB has none', () => assert.equal(thumb({ ...bar, track: 15 }), null));
  test('the length never exceeds the track', () => {
    assert.deepEqual(thumb({ ...bar, track: 100, view: 1000, content: 1001, scroll: 0 }), { length: 100, offset: 0 });
  });
  test('a view of 0 gives the shortest thumb', () => {
    assert.deepEqual(thumb({ ...bar, view: 0, scroll: 0 }), { length: 16, offset: 0 });
  });
});

describe('scrollAt', () => {
  test('400 px along gives 2400', () => assert.equal(scrollAt(bar, 400), 2400));
  test('a negative offset is held at 0', () => assert.equal(scrollAt(bar, -5), 0));
  test('an offset past the end is held at the full range', () => assert.equal(scrollAt(bar, 9999), 4800));
  test('the track start is 0 and the last offset is max', () => {
    assert.equal(scrollAt(bar, 0), 0);
    assert.equal(scrollAt(bar, 800), 4800);
  });
  test('one px along gives 6', () => assert.equal(scrollAt(bar, 1), 6));
  test('is 0 where there is nothing to scroll', () => {
    assert.equal(scrollAt({ ...bar, content: 1200 }, 400), 0);
    assert.equal(scrollAt({ ...bar, content: 800 }, 400), 0);
  });
  test('is 0 where the track is too short for a thumb', () => assert.equal(scrollAt({ ...bar, track: 12 }, 5), 0));
  test('is 0 where the thumb fills the track', () => assert.equal(scrollAt({ ...bar, track: 16 }, 5), 0));
});

describe('step', () => {
  const rows: ReadonlyArray<readonly [string, Bar, 'line' | 'page', -1 | 1, number]> = [
    ['line down from 0', { ...bar, scroll: 0 }, 'line', 1, 40],
    ['line down held at max', { ...bar, scroll: 4790 }, 'line', 1, 4800],
    ['line up held at 0', { ...bar, scroll: 20 }, 'line', -1, 0],
    ['page down from 0', { ...bar, scroll: 0 }, 'page', 1, 960],
    ['page up held at 0', { ...bar, scroll: 100 }, 'page', -1, 0],
    ['a short page steps one line', { ...bar, scroll: 0, page: 30 }, 'page', 1, 40],
  ];
  for (const [name, b, kind, dir, want] of rows) test(name, () => assert.equal(step(b, kind, dir), want));
  test('line up from the middle', () => assert.equal(step({ ...bar, scroll: 2400 }, 'line', -1), 2360));
  test('page up from the middle', () => assert.equal(step({ ...bar, scroll: 2400 }, 'page', -1), 1440));
  test('page down held at max', () => assert.equal(step({ ...bar, scroll: 4500 }, 'page', 1), 4800));
  test('is 0 where there is nothing to scroll', () => {
    assert.equal(step({ ...bar, content: 1200, scroll: 0 }, 'line', 1), 0);
    assert.equal(step({ ...bar, content: 800, scroll: 100 }, 'page', 1), 0);
  });
});

describe('trackSide', () => {
  const b = { ...bar, scroll: 2400 };
  test('399 is before the thumb', () => assert.equal(trackSide(b, 399), -1));
  test('400 is on the thumb', () => assert.equal(trackSide(b, 400), 0));
  test('599 is on the thumb', () => assert.equal(trackSide(b, 599), 0));
  test('600 is after the thumb', () => assert.equal(trackSide(b, 600), 1));
  test('a negative point is before the thumb', () => assert.equal(trackSide(b, -10), -1));
  test('a point far past the track is after the thumb', () => assert.equal(trackSide(b, 5000), 1));
  test('0 where there is no thumb', () => {
    assert.equal(trackSide({ ...bar, content: 1200, scroll: 0 }, 500), 0);
    assert.equal(trackSide({ ...bar, track: 12 }, 3), 0);
  });
});

describe('errors', () => {
  const fields = ['track', 'view', 'content', 'scroll', 'page'] as const;
  for (const f of fields) {
    for (const v of [-1, NaN, Infinity, -Infinity]) {
      test(`${f} of ${v} throws a RangeError from all four`, () => {
        const b = { ...bar, [f]: v };
        assert.throws(() => thumb(b), RangeError);
        assert.throws(() => scrollAt(b, 10), RangeError);
        assert.throws(() => step(b, 'line', 1), RangeError);
        assert.throws(() => trackSide(b, 10), RangeError);
      });
    }
  }
  for (const v of [NaN, Infinity, -Infinity]) {
    test(`an offset or point of ${v} throws a RangeError`, () => {
      assert.throws(() => scrollAt(bar, v), RangeError);
      assert.throws(() => trackSide(bar, v), RangeError);
    });
  }
  test('a negative offset or point does not throw', () => {
    assert.equal(scrollAt(bar, -1), 0);
    assert.equal(trackSide({ ...bar, scroll: 2400 }, -1), -1);
  });
  test('zeros do not throw', () => {
    const z = { track: 0, view: 0, content: 0, scroll: 0, page: 0 };
    assert.equal(thumb(z), null);
    assert.equal(scrollAt(z, 0), 0);
    assert.equal(step(z, 'page', 1), 0);
    assert.equal(trackSide(z, 0), 0);
  });
});

describe('purity', () => {
  test('equal arguments give equal results and the bar is untouched', () => {
    const b = { ...bar, scroll: 2400 };
    const copy = { ...b };
    assert.deepEqual(thumb(b), { length: 200, offset: 400 });
    assert.deepEqual(thumb(b), thumb(b));
    assert.deepEqual(b, copy);
  });
});

describe('invariant', () => {
  test('scrollAt(thumb offset) is within 3 of scroll, for scroll 0 to 4800 in steps of 24', () => {
    for (let s = 0; s <= 4800; s += 24) {
      const b = { ...bar, scroll: s };
      const t = thumb(b);
      assert.notEqual(t, null);
      assert.ok(Math.abs(scrollAt(b, (t as { offset: number }).offset) - s) <= 3, `at ${s}`);
    }
  });
});
