/**
 * Acceptance (the time machine tape plan, Task 1): the read-out's on-screen display. `osdOf` says what the screen shows for a rewind to
 * a time: null where there is no time, the REW arrow with no date while rewinding, the PLAY arrow with the date beside it otherwise.
 * `readOut` is not changed.
 *
 *   node --experimental-strip-types --no-warnings=ExperimentalWarning --test instances/divided-world/ui/time-machine/readout.acceptance.test.ts
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { osdOf, readOut } from './readout.ts';

const SHAPE = /^[A-Z]{3} \d{1,2} \d{1,2}:\d{2}(AM|PM)$/;
const noTimes: readonly string[] = ['', 'tomorrow', 'not a time', '2026-13-45T99:99:99Z', '2026-02-xx'];
const times: readonly string[] = ['2026-11-14T21:02:00.000Z', '2026-01-01T00:00:00.000Z', '2026-07-04T12:30:00Z', '2026-12-13T23:59:59Z', '2025-03-09T09:05:00.000Z'];

test('readOut: a time is written as month, day, hour:minute and AM or PM [holds]', () => {
  for (const iso of times) assert.match(readOut(iso), SHAPE, iso);
});

test('readOut: a string that is no time gives empty [holds]', () => {
  for (const iso of noTimes) assert.equal(readOut(iso), '', iso);
});

test('osdOf: undefined is null, rewinding or not', () => {
  assert.equal(osdOf(undefined, true), null);
  assert.equal(osdOf(undefined, false), null);
});

test('osdOf: strings that are no time are null, rewinding or not', () => {
  for (const iso of noTimes) {
    assert.equal(osdOf(iso, true), null, `${iso} rewinding`);
    assert.equal(osdOf(iso, false), null, `${iso} not rewinding`);
  }
});

test('osdOf: a time while rewinding is the REW arrow and word with no date', () => {
  for (const iso of times) assert.deepEqual(osdOf(iso, true), { mark: 'rew', word: 'REW', date: null }, iso);
});

test('osdOf: a time while not rewinding is the PLAY arrow and word with the read-out date', () => {
  for (const iso of times) {
    const osd = osdOf(iso, false);
    assert.ok(osd !== null, iso);
    assert.equal(osd.mark, 'play', iso);
    assert.equal(osd.word, 'PLAY', iso);
    assert.equal(osd.date, readOut(iso), iso);
  }
});

test('osdOf: the PLAY date has the read-out shape', () => {
  for (const iso of times) {
    const osd = osdOf(iso, false);
    assert.ok(osd !== null, iso);
    assert.match(osd.date ?? '', SHAPE, iso);
  }
});

test('osdOf: a result is an object with exactly mark, word and date', () => {
  for (const rewinding of [true, false]) assert.deepEqual(Object.keys(osdOf(times[0]!, rewinding) ?? {}).sort(), ['date', 'mark', 'word']);
});
