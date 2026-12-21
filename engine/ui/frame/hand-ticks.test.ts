/**
 * The hand's ticks, Task 5 of the hand sounds plan: `handTicks`. The builder's own tests, beyond the acceptance file's cases: rounding to whole milliseconds,
 * the gap judged against the last tick and not the last card, and the argument left alone.
 * Run under node's own runner: `node --experimental-strip-types --test <this file>`.
 */
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { handTicks, TICK_GAP_MS } from './hand-ticks.ts';

describe('handTicks, beyond the acceptance cases', () => {
  test('a delay that is not a whole millisecond is rounded once, and the gap is judged on the rounded times', () => {
    /* 0.0234s is 23ms and 0.0236s is 24ms: the second is a full gap after the tick at 0, the first is not. */
    assert.deepEqual(handTicks([0, 0.0234, 0.0236]).map((t) => [t.entrant, t.at]), [[0, 0], [2, 24]]);
    assert.deepEqual(handTicks([0.0004, 0.0306]).map((t) => t.at), [0, 31]);
  });
  test('a float product that falls just under a whole millisecond still rounds to it', () => {
    assert.deepEqual(handTicks([0, 0.07, 0.14]).map((t) => t.at), [0, 70, 140]);
  });
  test('a first card with a delay ticks at that delay', () => {
    assert.deepEqual(handTicks([0.05]), [{ entrant: 0, at: 50, kind: 'text', level: 1, step: 0 }]);
  });
  test('the list is a new array each time and the argument is neither changed nor kept', () => {
    const delays = [0, 0.03];
    const a = handTicks(delays);
    delays.push(0.06);
    assert.equal(a.length, 2);
    assert.notEqual(handTicks(delays), a);
  });
  test('the gap is judged against the last tick and not the last card', () => {
    /* 20ms after the tick at 0 is passed over; 40ms ticks; 50ms is 10 after that tick and is passed over. */
    assert.deepEqual(handTicks([0, 0.02, 0.04, 0.05]).map((t) => t.at), [0, 40]);
    assert.equal(TICK_GAP_MS, 24);
  });
});
