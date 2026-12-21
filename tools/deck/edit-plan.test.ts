/** Builder tests for the edit's arithmetic beyond the acceptance spec: fractional fps, touching silences, long decks, silencedetect's log, loudnorm's two passes. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { TARGET, duckSpans, formatLength, loudnormFilter, parseLoudnorm, parseSilences, shortfall, timeline } from './edit-plan.mjs';

test('timeline: fractional fps lengths add up and the last start plus length is the deck', () => {
  const sheet = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
  const out = timeline(sheet, { a: { frames: 1001, fps: 30000 / 1001 }, b: { frames: 7, fps: 60 }, c: { frames: 1, fps: 60 } });
  assert.ok(Math.abs(out[0]!.length - 1002001 / 30000) < 1e-9, `${out[0]!.length}`);
  assert.equal(out[1]!.start, out[0]!.length);
  assert.equal(out[2]!.start, out[0]!.length + out[1]!.length);
});

test('timeline: an empty sheet is an empty timeline, and a take no sheet entry names is ignored', () => {
  assert.deepEqual(timeline([], { x: { frames: 1, fps: 60 } }), []);
  assert.equal(timeline([{ id: 'a' }], { a: { frames: 60, fps: 60 }, x: { frames: 1, fps: 60 } }).length, 1);
});

test('duckSpans: silences that touch, and one that starts at length, leave no empty spans', () => {
  assert.deepEqual(duckSpans([{ start: 0, end: 1 }, { start: 1, end: 3 }, { start: 5, end: 6 }, { start: 6, end: 8 }], 8), [{ start: 3, end: 5 }]);
  assert.deepEqual(duckSpans([{ start: 4, end: 4 }], 4), [{ start: 0, end: 4 }]);
});

test('duckSpans: a silence inside an earlier one leaves the earlier one\'s end standing', () => {
  assert.deepEqual(duckSpans([{ start: 0, end: 5 }, { start: 3, end: 4 }], 8), [{ start: 5, end: 8 }]);
});

test('formatLength: ten minutes and more, and the hundredths carry', () => {
  assert.equal(formatLength(600), '10:00.00');
  assert.equal(formatLength(754.321), '12:34.32');
  assert.equal(formatLength(119.996), '2:00.00');
  assert.equal(formatLength(0.005), '0:00.01');
});

test('shortfall: a hundredth short is reported, and the message names both lengths', () => {
  assert.equal(shortfall(221.14, 221.15), 'the track is 3:41.14 and the deck is 3:41.15: 0.01 s short');
  assert.equal(shortfall(0, 1), 'the track is 0:00.00 and the deck is 0:01.00: 1.00 s short');
});

test('parseSilences: pairs start and end, and a trailing start with no end runs to the length', () => {
  const log = [
    '[silencedetect @ 0x1] silence_start: 0',
    '[silencedetect @ 0x1] silence_end: 2.5 | silence_duration: 2.5',
    'size=N/A time=00:00:03.00 bitrate=N/A',
    '[silencedetect @ 0x1] silence_start: 7.25',
    '[silencedetect @ 0x1] silence_end: 9 | silence_duration: 1.75',
    '[silencedetect @ 0x1] silence_start: 12.5',
  ].join('\n');
  assert.deepEqual(parseSilences(log, 14), [{ start: 0, end: 2.5 }, { start: 7.25, end: 9 }, { start: 12.5, end: 14 }]);
  assert.deepEqual(parseSilences('no silence here', 14), []);
});

test('parseSilences: a start slightly below zero is clamped and an end past the length is cut', () => {
  const log = 'silence_start: -0.0021\nsilence_end: 15.2 | silence_duration: 15.2';
  assert.deepEqual(parseSilences(log, 14), [{ start: 0, end: 14 }]);
});

test('parseSilences: an end with no start before it is dropped, and an exponent is read', () => {
  assert.deepEqual(parseSilences('silence_end: 1 | silence_duration: 1\nsilence_start: 2e-05\nsilence_end: 3 | silence_duration: 3', 5), [{ start: 2e-05, end: 3 }]);
});

test('parseLoudnorm: reads the JSON block loudnorm prints to the log, after other lines', () => {
  const log = 'size=N/A\n[Parsed_loudnorm_0 @ 0x2] \n{\n\t"input_i" : "-20.31",\n\t"input_tp" : "-3.10",\n\t"input_lra" : "5.20",\n\t"input_thresh" : "-30.9",\n\t"output_i" : "-14.1",\n\t"target_offset" : "0.05"\n}\n';
  assert.equal(parseLoudnorm(log).input_i, '-20.31');
  assert.throws(() => parseLoudnorm('nothing'), /loudnorm/);
});

test('parseLoudnorm: a silent mix, measured at -inf, is refused by name', () => {
  const log = '{\n\t"input_i" : "-inf",\n\t"input_tp" : "-inf",\n\t"input_lra" : "0.00",\n\t"input_thresh" : "-70.00",\n\t"target_offset" : "inf"\n}';
  assert.throws(() => parseLoudnorm(log), /the mix is silent/);
});

test('loudnormFilter: the second pass carries the first pass\'s measurements and the target', () => {
  const m = { input_i: '-20.31', input_tp: '-3.10', input_lra: '5.20', input_thresh: '-30.9', target_offset: '0.05' };
  const f = loudnormFilter(m);
  assert.ok(f.includes(`I=${TARGET.i}`) && f.includes(`TP=${TARGET.tp}`));
  for (const part of ['measured_I=-20.31', 'measured_TP=-3.10', 'measured_LRA=5.20', 'measured_thresh=-30.9', 'offset=0.05', 'linear=true']) assert.ok(f.includes(part), part);
  assert.ok(loudnormFilter().includes('print_format=json'));
});
