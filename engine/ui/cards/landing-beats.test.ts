/**
 * The builder's tests for the beats of a landing and the look a play lands with (play landing plan, Task 1): the
 * table's first row, a pace of 0.7 (where rounding each duration by itself matters), and a face-down play of a drawing
 * card. The acceptance pack beside it holds the rest. Run under node's own runner:
 * `node --experimental-strip-types --test <this file>`.
 */
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { landingBeats, landingLook } from './landing-beats.ts';

describe('landingBeats', () => {
  test('a cover at pace 1 with no index is the first row of the table', () => {
    assert.deepEqual({ ...landingBeats('cover', 1) }, {
      startAt: 0, throwMs: 300, hitAt: 300, floodMs: 135, shutAt: 435, holdMs: 280,
      openAt: 715, fallMs: 440, recedeAt: 768, recedeMs: 352, endsAt: 1155,
    });
  });

  test('a pace of 0.7 rounds each duration by itself, then sums', () => {
    assert.deepEqual({ ...landingBeats('cover', 0.7, 1) }, {
      startAt: 63, throwMs: 210, hitAt: 273, floodMs: 95, shutAt: 368, holdMs: 196,
      openAt: 564, fallMs: 308, recedeAt: 601, recedeMs: 246, endsAt: 872,
    });
  });
});

describe('landingLook', () => {
  test('a face-down play of a drawing card taps with the back and no flavor', () => {
    assert.deepEqual(
      { ...landingLook({ faceDown: true }, { alignment: 'sweet', draws: true }) },
      { kind: 'tap', face: 'back', flavor: null },
    );
  });
});
