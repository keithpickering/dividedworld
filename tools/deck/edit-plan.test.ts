/** Builder tests for the edit's arithmetic beyond the acceptance spec: fractional fps, touching silences, long decks, silencedetect's log, loudnorm's two passes. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { CEILING, duckSpans, formatLength, held, JOIN, kept, limiterFilter, loudnormFilter, lower, parseLoudnorm, parsePeak, parseSilences, shortfall, shown, soundPieces, stretches, TARGET, timeline } from './edit-plan.mjs';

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

const cut = (from: unknown, to: unknown) => ({ from, to, why: 'the scrub' }) as { from: number, to: number };

test('kept: a take with no cuts is kept whole, and cuts leave the frames before, between and after them', () => {
  assert.deepEqual(kept('a', 100), [{ from: 0, to: 100 }]);
  assert.deepEqual(kept('a', 100, []), [{ from: 0, to: 100 }]);
  assert.deepEqual(kept('a', 100, [cut(10, 20), cut(50, 90)]), [{ from: 0, to: 10 }, { from: 20, to: 50 }, { from: 90, to: 100 }]);
});

test('kept: a cut from the first frame or to the last, and cuts that touch, leave no empty piece', () => {
  assert.deepEqual(kept('a', 100, [cut(0, 20), cut(90, 100)]), [{ from: 20, to: 90 }]);
  assert.deepEqual(kept('a', 100, [cut(10, 20), cut(20, 30)]), [{ from: 0, to: 10 }, { from: 30, to: 100 }]);
});

test('kept: a stretch outside its take, out of order, overlapping, empty, backward or not in whole frames is refused by name', () => {
  const refused = (cuts: { from: number, to: number }[], ...says: RegExp[]) => {
    for (const say of says) assert.throws(() => kept('01-whoops', 100, cuts), say);
  };
  refused([cut(90, 101)], /01-whoops.*90 to 101/u, /outside/u, /100 frames/u);
  refused([cut(-1, 5)], /01-whoops.*-1 to 5/u, /outside/u);
  refused([cut(50, 60), cut(10, 20)], /01-whoops.*10 to 20/u, /out of order/u, /50 to 60/u);
  refused([cut(10, 30), cut(29, 40)], /01-whoops.*29 to 40/u, /overlaps/u, /10 to 30/u);
  refused([cut(10, 30), cut(10, 40)], /01-whoops.*10 to 40/u, /overlaps/u);
  refused([cut(10, 10)], /01-whoops.*10 to 10/u, /leaves out nothing/u);
  refused([cut(20, 10)], /01-whoops.*20 to 10/u, /leaves out nothing/u);
  refused([cut(1.5, 10)], /01-whoops.*1\.5 to 10/u, /whole frames/u);
  refused([cut(5, undefined)], /01-whoops.*5 to undefined/u, /whole frames/u);
  refused([cut('5', 10)], /whole frames/u);
  refused([cut(0, 100)], /01-whoops/u, /leave nothing/u);
  refused([null as unknown as { from: number, to: number }], /01-whoops.*whole frames/u);
  for (const cuts of [cut(1, 2), null, 'all']) refused(cuts as unknown as { from: number, to: number }[], /01-whoops.*not a list/u);
});

test('timeline: the lengths and the starts count what is left after the cuts, a take\'s own frame rate kept', () => {
  const sheet = [{ id: 'a' }, { id: 'b' }, { id: 'end' }], takes = { a: { frames: 600, fps: 60 }, b: { frames: 90, fps: 30 }, end: { frames: 240, fps: 60 } };
  assert.deepEqual(timeline(sheet, takes, { a: [cut(60, 180), cut(300, 360)], b: [cut(0, 30)] }), [{ id: 'a', start: 0, length: 7 }, { id: 'b', start: 7, length: 2 }, { id: 'end', start: 9, length: 4 }]);
  assert.deepEqual(timeline(sheet, takes, {}), timeline(sheet, takes));
});

test('timeline: cuts for a segment the sheet does not hold are refused by name, not ignored', () => {
  assert.throws(() => timeline([{ id: 'a' }], { a: { frames: 60, fps: 60 } }, { 'a-typo': [cut(1, 2)] }), /a-typo/u);
});

test('shown: a scene the list drops is left out, one with stretches or none stays, and the order is the sheet\'s', () => {
  const sheet = [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'end' }];
  assert.deepEqual(shown(sheet, { b: { drop: 'nothing new to see' }, c: [cut(1, 2)] }), [{ id: 'a' }, { id: 'c' }, { id: 'end' }]);
  assert.deepEqual(shown(sheet), sheet);
  assert.throws(() => shown(sheet, { 'b-typo': { drop: 'nothing new to see' } }), /b-typo/u);
  assert.throws(() => shown([{ id: 'a' }, { id: 'b' }], { a: { drop: 'one' }, b: { drop: 'two' } }), /drops every scene/u);
});

test('timeline: a dropped scene takes no time, needs no take, and the next one starts where it would have', () => {
  const sheet = [{ id: 'a' }, { id: 'b' }, { id: 'end' }], takes = { a: { frames: 120, fps: 60 }, end: { frames: 60, fps: 60 } };
  assert.deepEqual(timeline(sheet, takes, { b: { drop: 'nothing new to see' } }), [{ id: 'a', start: 0, length: 2 }, { id: 'end', start: 2, length: 1 }]);
});

test('a drop that does not say why is refused by name, not taken for a drop or for a whole take', () => {
  for (const bad of [{}, { drop: '' }, { drop: '  ' }, { drop: true }]) {
    assert.throws(() => timeline([{ id: 'a' }, { id: 'end' }], { a: { frames: 60, fps: 60 }, end: { frames: 60, fps: 60 } }, { a: bad as { drop: string } }), /"a".*"drop".*why/u);
  }
});

test('a cut list that is not an object of scenes is refused by name', () => {
  for (const bad of [null, [], [cut(1, 2)], 'all', 3]) assert.throws(() => shown([{ id: 'a' }], bad as unknown as Record<string, never>), /the cut list is not an object/u);
});

test('soundPieces: each join\'s two sides reach half the crossfade into what was left out, so the crossfaded whole is as long as the picture', () => {
  const pieces = soundPieces([{ from: 0, to: 60 }, { from: 120, to: 180 }, { from: 300, to: 360 }], 60, 48000);
  const half = JOIN * 48000 / 2;
  assert.deepEqual(pieces, [{ from: 0, to: 48000 + half }, { from: 96000 - half, to: 144000 + half }, { from: 240000 - half, to: 288000 }]);
  assert.equal(pieces.reduce((n, p) => n + p.to - p.from, 0) - 2 * JOIN * 48000, 3 * 48000);
  assert.deepEqual(soundPieces([{ from: 30, to: 60 }], 60, 48000), [{ from: 24000, to: 48000 }]);
});

test('the crossfade is no longer than a frame, so the shortest piece holds it whole', () => assert.ok(JOIN > 0.005 && JOIN < 1 / 60, `${JOIN}`));

const UI = 'instances/divided-world/ui/deck';
const read = (file: string) => JSON.parse(readFileSync(`${UI}/${file}`, 'utf8'));
for (const file of ['cuts-a.json', 'cuts-b.json']) test(`${file}: its segments are the sheet's, its stretches stand in order, each says why, and the pile-up and the end card stay`, () => {
  const sheet: { id: string }[] = read('run-sheet.json');
  const cuts: Record<string, { from: number, to: number, why: string }[] | { drop: string } | { hold: number, why: string }> = read(file);
  const left = shown(sheet, cuts).map((e) => e.id);
  assert.deepEqual(left.slice(-2), ['pile-up', 'end']);
  for (const [id, list] of Object.entries(cuts)) {
    if (!Array.isArray(list)) { assert.ok(('drop' in list ? list.drop : list.why).length > 10, `${id}: no why`); continue; }
    assert.ok(list.length > 0, `${id}: an empty list`);
    assert.equal(kept(id, Number.MAX_SAFE_INTEGER, list).length, list.length + 1, `${id}: two stretches touch`);
    for (const c of list) assert.ok(c.why?.length > 10, `${id} ${c.from}: no why`);
  }
});

test('a scene the list holds is that many frames longer, with nothing left out, and only a hold that is whole, says why and stands alone is taken', () => {
  const sheet = [{ id: 'a' }, { id: 'end' }], takes = { a: { frames: 180, fps: 60 }, end: { frames: 60, fps: 60 } };
  const cuts = { a: [{ from: 30, to: 60 }], end: { hold: 60, why: 'the track rings out' } };
  assert.deepEqual(timeline(sheet, takes, cuts), [{ id: 'a', start: 0, length: 2.5 }, { id: 'end', start: 2.5, length: 2 }]);
  assert.deepEqual(stretches('end', cuts), []);
  assert.equal(held('end', cuts), 60);
  assert.equal(held('a', cuts), 0);
  for (const bad of [{ hold: 0, why: 'x' }, { hold: 1.5, why: 'x' }, { hold: 60 }, { hold: 60, why: ' ' }]) assert.throws(() => shown(sheet, { end: bad } as never), /"end"/u, JSON.stringify(bad));
});

test('the ceiling comes down by what the finished film is over the target, and a little more, and stays where the film meets it', () => {
  assert.equal(lower(-2.5, TARGET.tp), null);
  assert.equal(lower(-2.5, -Infinity), null);
  assert.ok(Math.abs(lower(-2.5, TARGET.tp + 0.5)! - -3.3) < 1e-9);
  assert.match(limiterFilter(48000), new RegExp(`limit=${(10 ** (CEILING / 20)).toFixed(4)}:`, 'u'));
  assert.match(limiterFilter(48000, -6), /limit=0\.5012:/u);
});

test('parsePeak reads the true peak from the summary, silence included, and refuses a log with none', () => {
  assert.equal(parsePeak('  Integrated loudness:\n    I:         -14.1 LUFS\n\n  True peak:\n    Peak:       -2.1 dBFS\n'), -2.1);
  assert.equal(parsePeak('  True peak:\n    Peak:       -inf dBFS\n'), -Infinity);
  assert.throws(() => parsePeak('nothing'), /no true peak/u);
});
