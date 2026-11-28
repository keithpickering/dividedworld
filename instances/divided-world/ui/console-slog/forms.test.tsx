/**
 * The forms (forms.ts): a replace form is typed and costs units while the place counts only the post's own, art goes under the right line at three widths,
 * near and typed reach a run only from a press, an appendix is a prompt line and a text, an ink is lifted to 7:1, and a sparkle is the same cells for a frame.
 * Each test names the defect it is for.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'vitest';
import { parse } from '../../../../engine/bbcode/parse.ts';
import type { TextRun } from '../../../../engine/ui/bbcode/layers.tsx';
import { advance, contrast, countsOf, GROUND, indexOf, lifted, linesOf, placeOf, sparkleRows, streamOf, tell, type Stream } from './forms.ts';
import type { Unit } from './slog.ts';

const printed = (units: readonly Unit[]): string => units.map((u) => (u.kind === 'char' ? u.ch : '|')).join('');

const run = (start: number, end: number, plain: NonNullable<TextRun['plain']>, mode: TextRun['mode'] = 'replace', key = `r${start}`): TextRun => ({ start, end, key, z: 0, mode, render: () => null, plain });
const streamFor = (body: string, runs: readonly TextRun[]): Stream => streamOf(parse(body), runs, 16);
/** The lines a stream prints, by row (a soft break and a newline both end a line). */
const linesPrinted = (s: Stream): string[] => {
  const rows: string[] = [];
  for (const u of s.units) if (u.kind === 'char') rows[u.row ?? 0] = (rows[u.row ?? 0] ?? '') + u.ch;
  return Array.from(rows, (r) => r ?? '');
};
/** How many of the post's own units are in a stream's first `to` units (the form units are not the post's). */
const ownIn = (units: readonly Unit[], to: number): number => units.slice(0, to).filter((u) => !(u.kind === 'char' && u.form)).length;
const THIS = (column: number, columns: number, label: string): string[] => {
  const pad = (n: number) => ' '.repeat(Math.max(0, n));
  if (column + 5 + label.length <= columns) return [`${pad(column)}^`, `${pad(column)}|`, `${pad(column)}|___ ${label}`];
  if (column >= label.length + 4) return [`${pad(column)}^`, `${pad(column)}|`, `${pad(column - label.length - 4)}${label} ___|`];
  return [`${pad(column)}^`, `${pad(column)}|`, `${pad(column)}|`, label];
};

test('a replace form\'s characters are typed and cost units, its own words stay as free ghosts, and the place counts only the post\'s own', () => {
  const s = streamFor('a b c', [run(2, 3, { text: '[B]' })]);
  assert.equal(printed(s.units), 'a [B] c', 'the ghost prints nothing');
  const counts = countsOf(s.units);
  assert.equal(counts.own.at(-1), 5, 'five own units: the words, the ghost among them');
  assert.equal(counts.typed.at(-1), 7, 'the three form characters are typed; the ghost is not');
  assert.deepEqual(s.units.filter((u) => u.kind === 'char' && u.form).map((u) => (u as { ch: string }).ch), ['[', 'B', ']']);
  const at2 = indexOf(s.units, counts, { own: 2, extra: 0 });
  assert.equal(at2, 2);
  const after = advance(s.units, at2, 3);
  assert.equal(after, 6, 'three presses type the form, and the ghost is stepped over for nothing');
  assert.deepEqual(placeOf(counts, after), { own: 3, extra: 0 });
  assert.equal(indexOf(s.units, counts, { own: 3, extra: 0 }), 6, 'the place is the same after a reload: the form before it is drawn whole');
  assert.deepEqual(placeOf(counts, 4), { own: 2, extra: 2 }, 'partway through the form the place is two own units and two form characters');
});

test('a play landing before the cursor keeps the place: the same own words are out whatever forms stand before them', () => {
  const plain = streamFor('a b c d', []);
  const forms = streamFor('a b c d', [run(0, 1, { before: '<<', after: '>>', text: 'ZZZZ' })]);
  const place = { own: 5, extra: 0 };
  const [p, f] = [plain, forms].map((s) => ownIn(s.units, indexOf(s.units, countsOf(s.units), place)));
  assert.equal(p, 5);
  assert.equal(f, 5, 'the form before the cursor did not move the reader\'s place');
  assert.ok(forms.units.length > plain.units.length);
});

test('below art goes under the line its run ends on: wide (an arm to the right), medium (the mirror) and narrow (the label on a line of its own)', () => {
  const below = { art: THIS, label: 'THIS: x' };
  const wide = linesOf(streamFor('aa bb THIS cc', [run(6, 10, { below }, 'wrap')]), 40);
  assert.deepEqual(linesPrinted(wide), ['aa bb THIS cc', '         ^', '         |', '         |___ THIS: x']);
  const narrow = linesOf(streamFor('aa bb THIS cc', [run(6, 10, { below }, 'wrap')]), 12);
  assert.deepEqual(linesPrinted(narrow), ['aa bb THIS ', '         ^', '         |', '         |', 'THIS: x', 'cc'], 'cc wraps to its own line, and the art sits under the line THIS ends on');
  const mirror = linesOf(streamFor('aaaaaaaa THIS', [run(9, 13, { below }, 'wrap')]), 20);
  assert.deepEqual(linesPrinted(mirror), ['aaaaaaaa THIS', '            ^', '            |', ' THIS: x ___|']);
  /* The art is form units, a line's leading spaces ride with its first character, and it is typed like any. */
  const arts = wide.units.filter((u) => u.kind === 'char' && u.art);
  assert.equal(arts.every((u) => (u as { form?: true }).form === true), true);
  assert.equal((arts[0] as { ch: string }).ch, '         ^');
});

test('a run\'s end moves with the art above it, and a mark with only a below is met too', () => {
  const below = { art: (column: number) => [`${' '.repeat(column)}^`], label: 'x' };
  const mark = run(3, 3, { below }, 'mark');
  const s = linesOf(streamFor('abc def', [mark]), 40);
  assert.deepEqual(linesPrinted(s), ['abc def', '  ^'], 'the mark stands after the c, and the art goes under the line it is on, from the column of the last character before it');
});

test('the terminal wraps at word boundaries and cuts a word wider than a line', () => {
  assert.deepEqual(linesPrinted(linesOf(streamFor('one two three', []), 8)), ['one two ', 'three']);
  assert.deepEqual(linesPrinted(linesOf(streamFor('abcdefghij', []), 4)), ['abcd', 'efgh', 'ij']);
  assert.deepEqual(linesPrinted(linesOf(streamFor('one two three', []), 0)), ['one two three'], 'unmeasured: no wrapping');
});

test('near rises as the cursor closes on a run\'s end and typed fires once when a press passes it, never from a place only read', () => {
  const calls: string[] = [];
  const cue = run(6, 8, { near: (n) => calls.push(`near ${n}`), typed: () => calls.push('typed') }, 'wrap');
  const s = linesOf(streamFor('abcdefghij', [cue]), 0);
  const counts = countsOf(s.units);
  assert.equal(s.ends.get(cue), 8);
  tell(s, counts, 0, 3, 4);
  assert.deepEqual(calls, [], 'five units away, past the near window');
  tell(s, counts, 3, 6, 4);
  assert.deepEqual(calls, ['near 0.5']);
  tell(s, counts, 6, 9, 4);
  assert.deepEqual(calls, ['near 0.5', 'near 0', 'typed']);
  tell(s, counts, 9, 10, 4);
  assert.equal(calls.length, 3, 'a run already passed is not told again');
  calls.length = 0;
  assert.equal(indexOf(s.units, counts, { own: 9, extra: 0 }), 9);
  assert.deepEqual(calls, [], 'a place that is only read tells no one');
});

test('a press that passes several runs gives each near 0 and calls the last one\'s typed alone', () => {
  const calls: string[] = [];
  const a = run(1, 2, { near: () => calls.push('a near'), typed: () => calls.push('a typed') }, 'wrap', 'a');
  const b = run(4, 5, { near: () => calls.push('b near'), typed: () => calls.push('b typed') }, 'wrap', 'b');
  const s = linesOf(streamFor('abcdefg', [a, b]), 0);
  tell(s, countsOf(s.units), 0, 7, 3);
  assert.deepEqual(calls.sort(), ['a near', 'b near', 'b typed'].sort());
});

test('an appendix is printed after the post: a blank line, the prompt line dimmed, then its text, typed as units', () => {
  const mark = run(8, 8, { appendix: { name: 'continued.txt', text: 'the rest' } }, 'mark');
  const s = linesOf(streamFor('the post.', [mark]), 0);
  assert.deepEqual(linesPrinted(s), ['the post.', '', 'C:\\DW\\POSTS> type continued.txt', 'the rest']);
  const prompt = s.units.filter((u) => u.kind === 'char' && u.dim);
  assert.equal(prompt.map((u) => (u as { ch: string }).ch).join(''), 'C:\\DW\\POSTS> type continued.txt');
  assert.equal(s.units.filter((u) => u.kind === 'char' && u.form).length, prompt.length + 'the rest'.length);
});

test('every unit of a run carries its ink, the form\'s characters too', () => {
  const s = streamFor('a THIS b', [run(2, 6, { before: '(', ink: 'bright' }, 'wrap')]);
  assert.equal(s.units.filter((u) => u.kind === 'char' && u.ink === 'bright').map((u) => (u as { ch: string }).ch).join(''), '(THIS');
});

test('an ink under 7:1 on the ground is lifted toward white until it reads; one that reads is left alone', () => {
  assert.ok(contrast('#223344', '#050805') < 7);
  const up = lifted('#223344');
  assert.ok(contrast(up, '#050805') >= 7, up);
  assert.notEqual(up, '#223344');
  assert.equal(lifted('#33ff66'), '#33ff66');
  assert.ok(contrast(lifted('#000000'), '#050805') >= 7);
});

test('a sparkle is the same cells for the same frame, never in a cell the words fill, and none at density 0', () => {
  const sparkle = { glyphs: '*+', density: 0.5, seed: 3 };
  const a = sparkleRows(sparkle, 1, 30, 4, (r) => (r === 0 ? 10 : 0));
  assert.deepEqual(a, sparkleRows(sparkle, 1, 30, 4, (r) => (r === 0 ? 10 : 0)));
  assert.notDeepEqual(a, sparkleRows(sparkle, 2, 30, 4, (r) => (r === 0 ? 10 : 0)));
  assert.equal(a[0]!.slice(0, 10).trim(), '', 'the first ten cells of row 0 are the words\'');
  assert.ok(a.join('').trim().length > 0);
  assert.equal(sparkleRows({ ...sparkle, density: 0 }, 1, 30, 4, () => 0).join('').trim(), '');
});

test('the ground the inks are lifted against is the one the stylesheet paints', () => {
  const css = readFileSync('instances/divided-world/ui/console-slog/slog.css', 'utf8');
  assert.equal(css.match(/--dw-slog-ground:\s*(#[0-9a-fA-F]{6})/u)?.[1]?.toLowerCase(), GROUND);
});

test('a run at offset 0 and an appendix run are met: each has an end, and typed fires on the first press that passes it', () => {
  const calls: string[] = [];
  const first = run(0, 0, { typed: () => calls.push('first') }, 'mark', 'first');
  const tail = run(5, 5, { appendix: { name: 'x.txt', text: 'yy' }, typed: () => calls.push('tail') }, 'mark', 'tail');
  const s = linesOf(streamFor('hello', [first, tail]), 0);
  assert.equal(s.ends.get(first), 0);
  assert.equal(s.ends.get(tail), s.units.length, 'an appendix ends where its printed text does');
  const counts = countsOf(s.units);
  tell(s, counts, 0, 1, 4);
  assert.deepEqual(calls, ['first']);
  tell(s, counts, 1, s.units.length, 4);
  assert.deepEqual(calls, ['first', 'tail']);
});

test('a run whose words end in a newline puts its art under the line the words end on, from that line\'s column', () => {
  const below = { art: (column: number) => [`${' '.repeat(column)}^`], label: 'x' };
  const s = linesOf(streamFor('abc\ndef', [run(0, 4, { below }, 'wrap')]), 0);
  assert.deepEqual(linesPrinted(s).map((l) => l.replace('\n', '')), ['abc', '  ^', 'def']);
});
