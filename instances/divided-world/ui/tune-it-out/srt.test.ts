/**
 * The SRT parser for Tune It Out's clip subtitles (docs/plans/2026-11-29-tune-it-out-clips-design.md, section 2). Pure, no DOM. Each test names the defect it is for.
 *
 *   node --experimental-strip-types --no-warnings=ExperimentalWarning --test instances/divided-world/ui/tune-it-out/srt.test.ts
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cueAt, lastEnd, parseSrt, type Cue } from './srt.ts';

const TWO = '\uFEFF1\r\n00:00:01,000 --> 00:00:02,500\r\nHello there.\r\n\r\n2\r\n00:01:03,250 --> 00:01:04,000\r\nGoodbye.\r\n\r\n\r\n';

test('a two-cue file with a BOM and CRLF parses to two cues in seconds', () => {
  const { cues, faults } = parseSrt(TWO);
  assert.deepEqual(faults, []);
  assert.equal(cues.length, 2);
  assert.deepEqual([cues[0]!.start, cues[0]!.end], [1, 2.5]);
  assert.deepEqual([cues[1]!.start, cues[1]!.end], [63.25, 64]);
  assert.deepEqual(cues[0]!.lines, [[{ text: 'Hello there.', italic: false }]]);
});

test('a dot is accepted for the comma in a timestamp', () => {
  const { cues, faults } = parseSrt('1\n00:00:01.500 --> 00:00:02.000\nHi\n');
  assert.deepEqual(faults, []);
  assert.equal(cues[0]!.start, 1.5);
});

test("a cue's two lines stay two lines", () => {
  const { cues } = parseSrt('1\n00:00:01,000 --> 00:00:02,000\nfirst\nsecond\n');
  assert.equal(cues[0]!.lines.length, 2);
  assert.equal(cues[0]!.lines[1]![0]!.text, 'second');
});

test('<i> makes italic runs, and <b>x</b> is x', () => {
  const { cues } = parseSrt('1\n00:00:01,000 --> 00:00:02,000\nA <i>slanted</i> word\n\n2\n00:00:03,000 --> 00:00:04,000\n<b>x</b> {\\an8}<font color="red">y</font>\n');
  assert.deepEqual(cues[0]!.lines[0], [
    { text: 'A ', italic: false },
    { text: 'slanted', italic: true },
    { text: ' word', italic: false },
  ]);
  assert.deepEqual(cues[1]!.lines[0], [{ text: 'x y', italic: false }]);
});

test('a timing line that is not a timing line is a fault', () => {
  const { faults } = parseSrt('1\n00:00:01,000 --> 00:00:02,000\nok\n\n2\n00:00:03,000 -> 00:00:04,000\nok\n\n3\nnot a time\ntext\n');
  assert.deepEqual(faults, [
    'block 2: the timing line is not HH:MM:SS,mmm --> HH:MM:SS,mmm',
    'block 3: the timing line is not HH:MM:SS,mmm --> HH:MM:SS,mmm',
  ]);
});

test('a cue that ends before it starts is a fault', () => {
  const { faults } = parseSrt('1\n00:00:01,000 --> 00:00:02,000\nok\n\n2\n00:00:05,000 --> 00:00:04,000\nok\n\n3\n00:00:06,000 --> 00:00:07,000\nok\n');
  assert.deepEqual(faults, ['block 2: ends before it starts']);
});

test('a cue with no text is a fault', () => {
  const { faults } = parseSrt('1\n00:00:01,000 --> 00:00:02,000\nok\n\n2\n00:00:03,000 --> 00:00:04,000\n   \n\n3\n00:00:05,000 --> 00:00:06,000\n');
  assert.deepEqual(faults, ['block 2: has no text', 'block 3: has no text']);
});

test('a cue that starts before the one before it ends is a fault', () => {
  const { faults } = parseSrt('1\n00:00:01,000 --> 00:00:05,000\nok\n\n2\n00:00:04,000 --> 00:00:06,000\nok\n');
  assert.deepEqual(faults, ['block 2: starts before block 1 ends']);
});

test('an index that is not a number is a fault', () => {
  const { faults } = parseSrt('1\n00:00:01,000 --> 00:00:02,000\nok\n\ntwo\n00:00:03,000 --> 00:00:04,000\nok\n');
  assert.deepEqual(faults, ['block 2: the index is not a number']);
});

test('the cues are returned even when there are faults', () => {
  const { cues, faults } = parseSrt('1\n00:00:01,000 --> 00:00:02,000\nok\n\nx\n00:00:03,000 --> 00:00:04,000\nok\n');
  assert.equal(faults.length, 1);
  assert.equal(cues.length, 2);
});

test('an empty file has no cues and no faults', () => {
  for (const text of ['', '\uFEFF', '\r\n\r\n', '  \n']) assert.deepEqual(parseSrt(text), { cues: [], faults: [] });
});

test('a bare < in text is kept as text', () => {
  const { cues, faults } = parseSrt('1\n00:00:01,000 --> 00:00:02,000\nif a < b and c > d\n');
  assert.deepEqual(faults, []);
  assert.deepEqual(cues[0]!.lines, [[{ text: 'if a < b and c > d', italic: false }]]);
});

test('prose with a letter after < is kept as text: only the tags SRT files use are tags', () => {
  const { cues } = parseSrt('1\n00:00:01,000 --> 00:00:02,000\na<b and c>d, <font color="red">red</font>, <U>u</U>\n');
  assert.deepEqual(cues[0]!.lines, [[{ text: 'a<b and c>d, red, u', italic: false }]]);
});

test('italic carries across the lines of a cue and resets at the next cue', () => {
  const { cues } = parseSrt('1\n00:00:01,000 --> 00:00:02,000\n<i>one\ntwo</i>\n\n2\n00:00:03,000 --> 00:00:04,000\n<i>open\n\n3\n00:00:05,000 --> 00:00:06,000\nplain\n');
  assert.deepEqual(cues[0]!.lines, [[{ text: 'one', italic: true }], [{ text: 'two', italic: true }]]);
  assert.deepEqual(cues[2]!.lines, [[{ text: 'plain', italic: false }]]);
});

test('an overlap fault names the last block that parsed, not a bad-timing block between', () => {
  const { faults } = parseSrt('1\n00:00:01,000 --> 00:00:05,000\nok\n\n2\nnot a time\nok\n\n3\n00:00:03,000 --> 00:00:06,000\nok\n');
  assert.deepEqual(faults, ['block 2: the timing line is not HH:MM:SS,mmm --> HH:MM:SS,mmm', 'block 3: starts before block 1 ends']);
});

test('a zero-length cue is its own fault, and does not move the previous end', () => {
  const { faults } = parseSrt('1\n00:00:01,000 --> 00:00:05,000\nok\n\n2\n00:00:06,000 --> 00:00:06,000\nok\n\n3\n00:00:05,500 --> 00:00:07,000\nok\n');
  assert.deepEqual(faults, ['block 2: ends the moment it starts']);
});

test('a cue that ends before it starts does not move the previous end either', () => {
  const { faults } = parseSrt('1\n00:00:01,000 --> 00:00:05,000\nok\n\n2\n00:00:09,000 --> 00:00:08,000\nok\n\n3\n00:00:05,500 --> 00:00:07,000\nok\n');
  assert.deepEqual(faults, ['block 2: ends before it starts']);
});

test('a start equal to the previous start, after a cue with length, is an overlap', () => {
  const { faults } = parseSrt('1\n00:00:01,000 --> 00:00:03,000\nok\n\n2\n00:00:01,000 --> 00:00:02,000\nok\n');
  assert.deepEqual(faults, ['block 2: starts before block 1 ends']);
});

test('{\\an8} on its own line is stripped and the next line keeps its text', () => {
  const { cues, faults } = parseSrt('1\n00:00:01,000 --> 00:00:02,000\n{\\an8}\nHigh text\n');
  assert.deepEqual(faults, []);
  assert.deepEqual(cues[0]!.lines, [[{ text: 'High text', italic: false }]]);
});

test('a line of only tags is no text', () => {
  const { faults } = parseSrt('1\n00:00:01,000 --> 00:00:02,000\n<i></i>\n');
  assert.deepEqual(faults, ['block 1: has no text']);
});

test('a timestamp with missing millisecond digits is the timing-line fault', () => {
  const { faults } = parseSrt('1\n00:00:01,5 --> 00:00:02,000\nok\n');
  assert.deepEqual(faults, ['block 1: the timing line is not HH:MM:SS,mmm --> HH:MM:SS,mmm']);
});

const many: Cue[] = Array.from({ length: 1000 }, (_, i) => ({ start: i * 2, end: i * 2 + 1, lines: [[{ text: `c${i}`, italic: false }]] }));

test('cueAt finds the cue exactly at its start', () => {
  assert.equal(cueAt(many, 500)!.lines[0]![0]!.text, 'c250');
  assert.equal(cueAt(many, 0)!.lines[0]![0]!.text, 'c0');
});

test('cueAt finds the cue just before its end, and not at its end', () => {
  assert.equal(cueAt(many, 500.999)!.lines[0]![0]!.text, 'c250');
  assert.equal(cueAt(many, 501), null);
});

test('cueAt is null between cues, before the first and after the last', () => {
  assert.equal(cueAt(many, 1.5), null);
  assert.equal(cueAt(many, -1), null);
  assert.equal(cueAt(many, 1999), null);
  assert.equal(cueAt([], 1), null);
});

test('cueAt finds every one of 1000 cues', () => {
  for (let i = 0; i < many.length; i++) assert.equal(cueAt(many, i * 2 + 0.5), many[i]);
});

test('lastEnd is the latest end, or 0', () => {
  assert.equal(lastEnd(many), 1999);
  assert.equal(lastEnd([]), 0);
});
