/**
 * The read-out's on-screen display: REW while the rewind's streaks run, PLAY with the date after, nothing with no time.
 *
 *   node --experimental-strip-types --no-warnings=ExperimentalWarning --test instances/divided-world/ui/time-machine/readout.test.ts
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { osdOf, readOut } from './readout.ts';

const AT = '2026-11-14T21:02:00.000Z';

test('a rewind in progress shows REW and no date', () => {
  assert.deepEqual(osdOf(AT, true), { mark: 'rew', word: 'REW', date: null });
});

test('a play shows PLAY and the date as the read-out writes it', () => {
  assert.deepEqual(osdOf(AT, false), { mark: 'play', word: 'PLAY', date: readOut(AT) });
});

test('no time, or a string that is none, shows nothing either way', () => {
  for (const r of [true, false]) {
    assert.equal(osdOf(undefined, r), null);
    assert.equal(osdOf('', r), null);
    assert.equal(osdOf('later', r), null);
  }
});
