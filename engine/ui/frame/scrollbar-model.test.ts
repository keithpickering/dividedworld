/**
 * The board window plan, Task 2: the scrollbar's arithmetic (`thumb`, `scrollAt`, `step`, `trackSide`). The builder's own tests, written first:
 * the constants, the spec's table rows and examples, the rules, every RangeError, purity and the round trip.
 * Run under node's own runner: `node --experimental-strip-types --test <this file>`.
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { LINE, MIN_THUMB, REPEAT_DELAY_MS, REPEAT_EVERY_MS, scrollAt, step, thumb, trackSide } from './scrollbar-model.ts';
import type { Bar } from './scrollbar-model.ts';

const bar: Bar = { track: 1000, view: 1200, content: 6000, scroll: 0, page: 1000 };

describe('constants', () => {
  test('the thumb minimum, line, and repeat timings', () => {
    assert.equal(MIN_THUMB, 16);
    assert.equal(LINE, 40);
    assert.equal(REPEAT_DELAY_MS, 250);
    assert.equal(REPEAT_EVERY_MS, 50);
  });
});

describe('thumb: the spec table', () => {
  const rows: ReadonlyArray<readonly [string, Bar, { length: number; offset: number } | null]> = [
    ['scroll 0', { ...bar, scroll: 0 }, { length: 200, offset: 0 }],
    ['scroll 2400', { ...bar, scroll: 2400 }, { length: 200, offset: 400 }],
    ['scroll 4800', { ...bar, scroll: 4800 }, { length: 200, offset: 800 }],
    ['scroll 9999 held at max', { ...bar, scroll: 9999 }, { length: 200, offset: 800 }],
    ['content equals view', { ...bar, content: 1200, scroll: 0 }, null],
    ['content under view', { ...bar, content: 800, scroll: 0 }, null],
    ['huge content, length at the minimum', { ...bar, content: 600000, scroll: 598800 }, { length: 16, offset: 984 }],
    ['track under the minimum', { ...bar, track: 12, scroll: 0 }, null],
    ['small range', { ...bar, content: 1250, scroll: 50 }, { length: 960, offset: 40 }],
  ];
  for (const [name, b, want] of rows) test(name, () => assert.deepEqual(thumb(b), want));
});

describe('thumb: the rules', () => {
  test('a track of exactly MIN_THUMB gets a thumb that fills it', () => {
    assert.deepEqual(thumb({ ...bar, track: 16 }), { length: 16, offset: 0 });
  });
  test('a track just under MIN_THUMB gets none', () => assert.equal(thumb({ ...bar, track: 15 }), null));
  test('the length never exceeds the track', () => {
    assert.deepEqual(thumb({ ...bar, track: 100, view: 1000, content: 1001, scroll: 0 }), { length: 100, offset: 0 });
  });
  test('a view of 0 gives the shortest thumb, not an error', () => {
    assert.deepEqual(thumb({ ...bar, view: 0, scroll: 0 }), { length: 16, offset: 0 });
  });
  test('a scroll above max is held at max', () => {
    assert.deepEqual(thumb({ ...bar, scroll: 4801 }), thumb({ ...bar, scroll: 4800 }));
  });
  test('a negative scroll is a RangeError, not held at 0', () => {
    assert.throws(() => thumb({ ...bar, scroll: -50 }), RangeError);
  });
  test('zeros give no thumb', () => {
    assert.equal(thumb({ track: 0, view: 0, content: 0, scroll: 0, page: 0 }), null);
  });
});

describe('scrollAt: the spec examples', () => {
  test('400 px along gives 2400', () => assert.equal(scrollAt(bar, 400), 2400));
  test('a negative offset gives 0', () => assert.equal(scrollAt(bar, -5), 0));
  test('an offset past the end gives max', () => assert.equal(scrollAt(bar, 9999), 4800));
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

describe('step: the spec table', () => {
  const rows: ReadonlyArray<readonly [string, Bar, 'line' | 'page', -1 | 1, number]> = [
    ['line down from 0', { ...bar, scroll: 0 }, 'line', 1, 40],
    ['line down held at max', { ...bar, scroll: 4790 }, 'line', 1, 4800],
    ['line up held at 0', { ...bar, scroll: 20 }, 'line', -1, 0],
    ['page down from 0', { ...bar, scroll: 0 }, 'page', 1, 960],
    ['page up held at 0', { ...bar, scroll: 100 }, 'page', -1, 0],
    ['a short page steps one line', { ...bar, scroll: 0, page: 30 }, 'page', 1, 40],
  ];
  for (const [name, b, kind, dir, want] of rows) test(name, () => assert.equal(step(b, kind, dir), want));
});

describe('step: the rules', () => {
  test('line up from the middle', () => assert.equal(step({ ...bar, scroll: 2400 }, 'line', -1), 2360));
  test('page up from the middle', () => assert.equal(step({ ...bar, scroll: 2400 }, 'page', -1), 1440));
  test('page down held at max', () => assert.equal(step({ ...bar, scroll: 4500 }, 'page', 1), 4800));
  test('a scroll above max is held at max whatever the step', () => {
    assert.equal(step({ ...bar, scroll: 9999 }, 'line', -1), 4800);
    assert.equal(step({ ...bar, scroll: 9999 }, 'line', 1), 4800);
  });
  test('is 0 where there is nothing to scroll', () => {
    assert.equal(step({ ...bar, content: 1200, scroll: 0 }, 'line', 1), 0);
    assert.equal(step({ ...bar, content: 800, scroll: 100 }, 'page', 1), 0);
  });
  test('view of 0 is not an error and steps as the rules say', () => {
    assert.equal(step({ ...bar, view: 0, scroll: 0 }, 'line', 1), 40);
  });
});

describe('trackSide: the spec examples', () => {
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

describe('RangeError', () => {
  const fields = ['track', 'view', 'content', 'scroll', 'page'] as const;
  for (const f of fields) {
    for (const v of [-1, NaN, Infinity, -Infinity]) {
      test(`${f} of ${v} throws from all four functions`, () => {
        const b = { ...bar, [f]: v };
        assert.throws(() => thumb(b), RangeError);
        assert.throws(() => scrollAt(b, 10), RangeError);
        assert.throws(() => step(b, 'line', 1), RangeError);
        assert.throws(() => trackSide(b, 10), RangeError);
      });
    }
  }
  for (const v of [NaN, Infinity, -Infinity]) {
    test(`an offset or point of ${v} throws`, () => {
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

describe('round trip', () => {
  test('scrollAt(thumb offset) is within 3 of scroll, for scroll 0 to 4800 in steps of 24', () => {
    for (let s = 0; s <= 4800; s += 24) {
      const b = { ...bar, scroll: s };
      const t = thumb(b);
      assert.notEqual(t, null, `thumb at ${s}`);
      const back = scrollAt(b, (t as { offset: number }).offset);
      assert.ok(Math.abs(back - s) <= 3, `at ${s}: got ${back}`);
    }
  });
});
