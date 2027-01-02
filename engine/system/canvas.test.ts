import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CANVAS, canvasGuide, paint, spriteProblems, type Painted, type ReadySprite, type Sprite, type Sprites } from './canvas.ts';
import { GLYPHS } from './canvas-font.ts';

const NONE: Sprites = { ready: [], own: [] };
const draw = (lines: readonly string[], sprites: Sprites = NONE) => paint(lines.join('\n'), sprites);
const at = (p: Painted, x: number, y: number) => {
  const i = (y * 256 + x) * 4;
  return `#${[...p.rgba.subarray(i, i + 3)].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
};
const W = '#ffffff', R = '#ff0000', G = '#00ff00', B = '#0000ff', K = '#000000';
/** The canvas as "x,y" for every pixel of one color. */
function colored(p: Painted, color = R): string[] {
  const out: string[] = [];
  for (let y = 0; y < 224; y++) for (let x = 0; x < 256; x++) if (at(p, x, y) === color) out.push(`${x},${y}`);
  return out;
}
/** A corner of the canvas as letters, '#' where it has the color. */
const picture = (p: Painted, x: number, y: number, w: number, h: number, color = R) =>
  Array.from({ length: h }, (_, j) => Array.from({ length: w }, (_, i) => (at(p, x + i, y + j) === color ? '#' : '.')).join(''));
const dot: Sprite = { name: 'dot', colors: { a: R }, rows: ['a'] };
const DOT: Sprites = { ready: [], own: [dot] };
const ball: ReadySprite = { name: 'ball', colors: { a: B }, rows: ['a'], about: 'a blue ball' };
const why = (p: Painted) => p.skipped.map((s) => s.why);
const same = (a: Painted, b: Painted) => assert.ok(Buffer.from(a.rgba).equals(Buffer.from(b.rgba)), 'the two pictures differ');

// Reading lines

test('a source that is not a string is an empty drawing', () => {
  for (const source of [null, undefined, 7, {}]) {
    const p = paint(source as unknown as string, NONE);
    assert.deepEqual([p.marks, p.skipped.length, colored(p, W).length], [0, 0, 256 * 224]);
  }
});

test('lines may end in \\r\\n, and blanks may be spaces or tabs', () => {
  const p = paint('  rect\t0 0  2 2\t#f00  \r\n```\r\n\r\nrect 4 0 1 1 #00f\r\n', NONE);
  assert.deepEqual([at(p, 1, 1), at(p, 4, 0), p.skipped.length, p.marks], [R, B, 0, 2]);
});

test('the 200th line is read, and blanks and fences after it are no entry', () => {
  const p = draw([...Array<string>(199).fill(''), 'rect 0 0 1 1 #f00', '', '  ```', ' \t ', '```text', '']);
  assert.deepEqual([at(p, 0, 0), p.skipped.length], [R, 0]);
});

test('the one entry past line 200 is numbered at the first line that says something', () => {
  const p = draw([...Array<string>(200).fill(''), '```', '', 'rect 0 0 1 1 #f00', 'wobble']);
  assert.deepEqual(p.skipped.map((s) => [s.line, s.text]), [[203, 'rect 0 0 1 1 #f00']]);
  assert.match(why(p)[0]!, /200/);
  assert.equal(at(p, 0, 0), W);
  assert.deepEqual(draw([...Array<string>(200).fill(''), 'x']).skipped.map((s) => s.line), [201]);
});

test('a line is read only to its first 4,000 characters', () => {
  assert.equal(at(draw([`rect 0 0 2 2${' '.repeat(3984)}#f00`]), 0, 0), R, 'ends at 4,000');
  assert.equal(at(draw([`rect 0 0 2 2${' '.repeat(3985)}#f00`]), 0, 0), W, 'ends at 4,001: the color is cut short');
});

// Numbers, words and colors

test('a number may carry a sign and begin or end with its point', () => {
  assert.deepEqual(colored(draw(['rect +1 .6 2. 1.4 #f00'])), ['1,1', '2,1']);
});

test('exponents, hex, Infinity and NaN are no numbers', () => {
  for (const n of ['1e2', '0x10', 'Infinity', 'NaN', '1_0', '.', '+', '1..2', '--1']) {
    const p = draw([`rect ${n} 0 1 1 #f00`]);
    assert.deepEqual([p.skipped.length, p.marks], [1, 0], n);
  }
});

test('a number is brought to within a million either way', () => {
  assert.equal(colored(draw(['rect -5000000 0 1000000000 1 #f00'])).length, 0, 'both are a million, which ends left of the canvas');
  assert.deepEqual(colored(draw(['rect -999999 0 1000000 1 #f00'])), ['0,0']);
  assert.deepEqual(colored(draw([`rect -999999 0 ${'9'.repeat(400)} 1 #f00`])), ['0,0']);
  assert.equal(colored(draw(['rect -1000001 0 1000001 1 #f00'])).length, 0);
});

test('words after a complete command are ignored', () => {
  const p = draw(['bg #00f please', 'rect 0 0 1 1 #f00 # the dot', 'put dot 2 0 1 sideways flip', 'text 0 20 1 #000 none ok'], DOT);
  assert.deepEqual([p.skipped.length, p.marks, at(p, 0, 0), at(p, 2, 0), at(p, 9, 9)], [0, 3, R, R, B]);
});

test('why says what a command takes, what is no color and what is no sprite', () => {
  assert.deepEqual(why(draw(['rect 1', 'rect 0 0 1 1 red', 'put nobody 0 0 1', 'nobody 0 0'])), [
    'rect takes X Y W H COLOR',
    '"red" is not a color, which is #rrggbb',
    'no sprite is called "nobody"',
    'there is no command or sprite called "nobody"',
  ]);
  assert.deepEqual(why(draw(['bg', 'box 1 2 3 #000', 'put dot 1 1', 'tile dot 1 1 1 1', 'poly #000 1 1'], DOT)), [
    'bg takes COLOR', 'box takes X Y W H COLOR', 'put takes NAME X Y SCALE [flip]',
    'tile takes NAME X Y SCALE COLUMNS ROWS [flip]', 'poly takes COLOR then 3 to 40 corners, each X Y',
  ]);
});

test('prototype names are ordinary words', () => {
  const p = draw(['constructor 1 1 1', '__proto__', 'put toString 1 1 1', 'hasOwnProperty']);
  assert.equal(p.skipped.length, 4);
  const made = draw(['sprite constructor a=#f00', 'a', 'end', 'constructor 1 1 1']);
  assert.deepEqual([at(made, 1, 1), made.own[0]?.name], [R, 'constructor']);
});

test('a skipped line keeps nothing a database would refuse, and no half of a pair', () => {
  const p = draw(['wo\u0000b\u0007b\tl\u007fe\u009f\ud800 \udc00x', `${'y'.repeat(119)}💥`, `${'y'.repeat(118)}💥z`]);
  assert.deepEqual(p.skipped.map((s) => s.text), ['wo?b?b l?e?\ufffd \ufffdx', 'y'.repeat(119), `${'y'.repeat(118)}💥`]);
  const long = draw([`${'z'.repeat(3000)} 1`, `rect 0 0 1 1 ${'\u0000'.repeat(3000)}`]);
  assert.ok(long.skipped.every((s) => s.why.length < 100 && !/[\u0000-\u001f]/.test(s.why)), JSON.stringify(why(long)));
});

// Rectangles, ovals, lines and shapes

test('a width or height of nothing or less draws nothing and is not skipped', () => {
  for (const command of ['rect', 'box', 'oval']) {
    for (const size of ['0 5', '5 0', '-3 5', '5 -3']) {
      const p = draw([`${command} 10 10 ${size} #f00`]);
      assert.deepEqual([colored(p).length, p.marks, p.skipped.length], [0, 0, 0], `${command} ${size}`);
    }
  }
});

test('a box 1 or 2 wide or tall is filled', () => {
  for (const [w, h] of [[1, 1], [1, 4], [2, 2], [2, 5], [5, 1], [5, 2]]) same(draw([`box 3 3 ${w} ${h} #f00`]), draw([`rect 3 3 ${w} ${h} #f00`]));
});

test('what hangs off the canvas is cut at every side', () => {
  assert.deepEqual(colored(draw(['rect 255 223 9 9 #f00'])), ['255,223']);
  assert.deepEqual(colored(draw(['rect -8 -8 9 9 #f00'])), ['0,0']);
  assert.deepEqual(colored(draw(['rect 256 0 1 1 #f00', 'rect 0 224 1 1 #f00', 'rect -1 0 1 1 #f00', 'rect 0 -1 1 1 #f00'])), []);
});

test('ovals of every size touch all four sides and are symmetric both ways', () => {
  for (const [w, h] of [[256, 8], [8, 224], [2, 100], [9, 200], [200, 9], [1, 1], [1, 7], [7, 1], [2, 2], [3, 5], [8, 8], [21, 13], [4, 224]]) {
    const p = draw([`oval 0 0 ${w} ${h} #f00`]);
    const rows = picture(p, 0, 0, w!, h!);
    assert.equal(colored(p).length, rows.join('').split('#').length - 1, `${w}x${h} inside`);
    assert.ok(rows[0]!.includes('#') && rows[h! - 1]!.includes('#'), `${w}x${h} top and bottom`);
    assert.ok(rows.some((r) => r.startsWith('#')) && rows.some((r) => r.endsWith('#')), `${w}x${h} sides`);
    assert.deepEqual(rows, [...rows].reverse(), `${w}x${h} up and down`);
    assert.deepEqual(rows, rows.map((r) => [...r].reverse().join('')), `${w}x${h} left and right`);
    if (w! >= 8 && h! >= 8) assert.equal(rows[0]![0], '.', `${w}x${h} corner`);
  }
});

test('an oval of 8 by 8 is the pixels whose centers are inside, and its middle rows', () => {
  assert.deepEqual(picture(draw(['oval 5 5 8 8 #f00']), 5, 5, 8, 8), [
    '..####..', '.######.', '########', '########', '########', '########', '.######.', '..####..']);
});

test('an oval partly off the canvas is the same oval, cut', () => {
  const whole = picture(draw(['oval 10 10 20 30 #f00']), 20, 25, 10, 15);
  assert.deepEqual(picture(draw(['oval -10 -15 20 30 #f00']), 0, 0, 10, 15), whole);
});

test('a thin line is one pixel a step, both ends in, the same from either end', () => {
  assert.deepEqual(picture(draw(['line 0 0 5 2 1 #f00']), 0, 0, 6, 3), ['##....', '..##..', '....##']);
  assert.deepEqual(picture(draw(['line 0 0 2 5 1 #f00']), 0, 0, 3, 6), ['#..', '#..', '.#.', '.#.', '..#', '..#']);
  same(draw(['line 3 9 40 2 1 #f00']), draw(['line 40 2 3 9 1 #f00']));
  same(draw(['line 9 3 2 40 1 #f00']), draw(['line 2 40 9 3 1 #f00']));
  same(draw(['line 0 0 5 1 1 #f00']), draw(['line 5 1 0 0 1 #f00']));
  assert.deepEqual(colored(draw(['line 7 7 7 7 1 #f00'])), ['7,7']);
});

test('a line from far off is clipped by its arithmetic', () => {
  assert.deepEqual(colored(draw(['line -1000000 5 1000000 5 1 #f00'])).length, 256);
  assert.deepEqual(colored(draw(['line 5 1000000 5 -1000000 1 #f00'])).length, 224);
  assert.deepEqual(picture(draw(['line -100000 -100000 100000 100000 1 #f00']), 0, 0, 3, 3), ['#..', '.#.', '..#']);
});

test('a level or upright line is exactly THICK across, and both ends are colored', () => {
  for (const thick of [1, 2, 3, 4, 5, 6, 7, 8, 32]) {
    const level = draw([`line 50 100 150 100 ${thick} #f00`]);
    const upright = draw([`line 100 50 100 150 ${thick} #f00`]);
    const ys = colored(level).filter((s) => s.startsWith('100,')).map((s) => Number(s.split(',')[1]));
    const xs = colored(upright).filter((s) => s.endsWith(',100')).map((s) => Number(s.split(',')[0]));
    const top = 100 - Math.floor(thick / 2);
    for (const got of [ys, xs]) assert.deepEqual(got, Array.from({ length: thick }, (_, i) => top + i), `${thick}`);
    assert.deepEqual([at(level, 50, 100), at(level, 150, 100), at(upright, 100, 50), at(upright, 100, 150)], [R, R, R, R], `${thick} ends`);
  }
});

test('a thick line slanted has both ends colored, and a dot of a line is round', () => {
  const p = draw(['line 10 10 40 25 2 #f00']);
  assert.deepEqual([at(p, 10, 10), at(p, 40, 25)], [R, R]);
  assert.deepEqual(picture(draw(['line 5 5 5 5 5 #f00']), 3, 3, 5, 5), ['.###.', '#####', '#####', '#####', '.###.']);
});

test('poly fills its inside and its edges', () => {
  assert.deepEqual(picture(draw(['poly #f00 0 0 4 0 4 4 0 4']), 0, 0, 6, 6), ['#####.', '#####.', '#####.', '#####.', '#####.', '......']);
  assert.deepEqual(picture(draw(['poly #f00 0 0 4 0 0 4']), 0, 0, 5, 5), ['#####', '####.', '###..', '##...', '#....']);
});

test('a flat or thin poly still shows', () => {
  assert.equal(colored(draw(['poly #f00 10 10 20 10 30 10'])).length, 21);
  assert.equal(colored(draw(['poly #f00 10 10 10 20 10 15'])).length, 11);
  assert.deepEqual(colored(draw(['poly #f00 7 7 7 7 7 7'])), ['7,7']);
});

test('poly fills by nonzero winding', () => {
  const p = draw(['poly #f00 50 0 20 90 100 30 0 30 80 90']);
  assert.equal(at(p, 50, 45), R, 'the middle of a star');
  const notched = draw(['poly #f00 0 0 40 0 40 40 30 40 30 10 10 10 10 40 0 40']);
  assert.deepEqual([at(notched, 20, 30), at(notched, 5, 30), at(notched, 35, 30)], [W, R, R]);
});

test('poly takes 3 to 40 corners, all of them numbers in pairs', () => {
  const corners = (n: number) => Array.from({ length: n }, (_, i) => `${i} ${i % 2}`).join(' ');
  assert.equal(draw([`poly #f00 ${corners(3)}`, `poly #f00 ${corners(40)}`]).marks, 2);
  for (const line of [`poly #f00 ${corners(2)}`, `poly #f00 ${corners(41)}`, 'poly #f00 1 1 2 2 3 3 4', 'poly #f00 1 1 2 2 3 3 ok', 'poly red 1 1 2 2 3 3']) {
    const p = draw([line]);
    assert.deepEqual([p.marks, p.skipped.length], [0, 1], line.slice(0, 40));
  }
});

// Text

const ink = (c: string) => GLYPHS[c]!.flatMap((row, j) => [...row].flatMap((v, i) => (v === '#' ? [[i, j] as const] : [])));
const expected = (words: string, x: number, y: number, size: number) =>
  [...words].flatMap((c, n) => ink(c).flatMap(([i, j]) => Array.from({ length: size * size }, (_, s) =>
    `${x + n * 6 * size + i * size + (s % size)},${y + (j + 1) * size + Math.floor(s / size)}`)));
const sorted = (a: string[]) => [...a].sort();

test('each glyph sits in its cell a blank row down, SIZE canvas pixels to each of its own', () => {
  for (const size of [1, 3]) assert.deepEqual(sorted(colored(draw([`text 10 20 ${size} #f00 none Ag`]))), sorted(expected('Ag', 10, 20, size)));
});

test('words keep their inner blanks, and a tab is a blank', () => {
  assert.deepEqual(sorted(colored(draw(['text 0 0 1 #f00 none   a  b  ']))), sorted(expected('a  b', 0, 0, 1)));
  same(draw(['text 0 0 1 #f00 none a\tb']), draw(['text 0 0 1 #f00 none a b']));
});

test('one ? for each character outside printable ASCII', () => {
  same(draw(['text 0 0 1 #000 none a💥é~b']), draw(['text 0 0 1 #000 none a??~b']));
  same(draw(['text 0 0 1 #000 none ‘’‚‛“”„‟–—―']), draw(['text 0 0 1 #000 none \'\'\'\'""""---']));
});

test('the outline is the letters grown a font pixel every way, all under all the letters', () => {
  for (const size of [1, 2]) {
    const p = draw([`text 20 20 ${size} #f00 #00f HI`]);
    const letters = new Set(expected('HI', 20, 20, size));
    const grown = new Set<string>();
    for (const s of letters) {
      const [x, y] = s.split(',').map(Number);
      for (let dx = -size; dx <= size; dx++) for (let dy = -size; dy <= size; dy++) grown.add(`${x! + dx},${y! + dy}`);
    }
    assert.deepEqual(sorted(colored(p)), sorted([...letters]), `${size} letters`);
    assert.deepEqual(sorted(colored(p, B)), sorted([...grown].filter((s) => !letters.has(s))), `${size} outline`);
  }
});

test('none is any case, and text with no words is skipped', () => {
  assert.equal(draw(['text 0 0 1 #000 NONE a']).marks, 1);
  for (const line of ['text 0 0 1 #000 none', 'text 0 0 1 #000 none    ', 'text 0 0 1 #000', 'text 0 0 big #000 none a', 'text 0 0 1 red none a', 'text 0 0 1 #000 red a']) {
    assert.deepEqual([draw([line]).skipped.length, draw([line]).marks], [1, 0], line);
  }
});

test('the cells at the edges of the canvas are drawn', () => {
  assert.deepEqual(sorted(colored(draw(['text -8 0 2 #f00 none HH']))), sorted(expected('HH', -8, 0, 2).filter((s) => !s.startsWith('-'))));
  assert.equal(draw(['text 256 0 1 #000 #f00 H']).marks, 1, 'its outline reaches back');
  assert.equal(draw(['text 257 0 1 #000 #f00 H']).marks, 0);
  assert.equal(draw(['text -5 0 1 #000 #f00 H']).marks, 1);
  assert.equal(draw(['text -6 0 1 #000 #f00 H']).marks, 0);
  assert.equal(draw(['text -1000000 0 1 #000 none ' + 'M'.repeat(3000)]).marks, 0);
});

// Sprites defined in the source

test('a blank line within a sprite that ends is a see-through row, and rows past 32 are cut', () => {
  const p = draw(['sprite s a=#f00', 'a', '', '```', 'a', '  END  ', 'put s 0 0 1']);
  assert.deepEqual(picture(p, 0, 0, 1, 4), ['#', '.', '#', '.']);
  const tall = draw(['sprite s a=#f00', ...Array<string>(40).fill('a'), 'end', 'put s 0 0 1']);
  assert.deepEqual([colored(tall).length, tall.own[0]!.rows.length, tall.skipped.length], [32, 32, 0]);
});

test('the search for end stops at the next sprite', () => {
  const p = draw(['sprite s a=#f00', 'a', '', 'rect 9 9 1 1 #00f', 'sprite t a=#0f0', 'a', 'end', 's 0 0 1', 't 1 0 1']);
  assert.deepEqual([at(p, 0, 0), at(p, 1, 0), at(p, 9, 9), p.skipped.length], [R, G, B, 0]);
  const touching = draw(['sprite s a=#f00', 'a', 'Sprite t a=#0f0', 'a', 'end', 's 0 0 1', 't 1 0 1']);
  assert.deepEqual([at(touching, 0, 0), at(touching, 1, 0), at(touching, 0, 1)], [R, G, W]);
});

test('a command after a blank line ends a sprite without end, so a stray end later does not swallow the drawing', () => {
  const p = draw(['sprite s a=#f00', 'aa', '', 'rect 50 50 1 1 #00f', 'put s 10 10 1', 'end']);
  assert.deepEqual([at(p, 10, 10), at(p, 50, 50)], [R, B]);
  assert.deepEqual(p.skipped.map((s) => s.line), [6]);
  const rows = draw(['sprite s a=#f00 p=#0f0 u=#0f0 t=#0f0', 'a', '', 'put', 'end', 'put s 0 0 1', 'rect 5 5 1 1 #00f']);
  assert.deepEqual([at(rows, 0, 2), at(rows, 5, 5)], [G, B], 'a row that only spells a command is a row');
});

test('a put without its word, or a command in capitals, ends a sprite the same way', () => {
  const p = draw(['sprite s a=#f00', 'aa', '', 's 10 10 1', 'end', 'sprite t a=#0f0', 'a', '', 'RECT 50 50 1 1 #00f', 'end']);
  assert.deepEqual([at(p, 10, 10), at(p, 50, 50), p.marks], [R, B, 2]);
  const ground = draw(['sprite t a=#0f0', 'a', '', 'BG #00f', 'end']);
  assert.equal(at(ground, 9, 9), B);
  const rows = draw(['sprite s a=#f00', 'a', '', 'a 1 1', 'a 1 1 1', '', 'a 1 x 1', 'end', 'put s 0 0 1']);
  assert.deepEqual([at(rows, 0, 2), at(rows, 0, 3), at(rows, 0, 5), rows.skipped], [R, R, R, []],
    'two numbers, a letter among them, or no blank line just before: rows');
  const digits = draw(['sprite s 1=#f00', '1', '', '1 1 1 1', 'end', 'put s 0 0 1']);
  assert.deepEqual([at(digits, 6, 2), digits.skipped], [R, []], 'a row of digits and blanks is a row');
});

test('blanks at the end of a row do not widen a sprite', () => {
  assert.deepEqual(draw(['sprite s a=#f00', 'a   ', 'end', 'put s 0 0 1']).own[0]!.rows, ['a']);
});

test('the entry past line 200 is cleaned and cut like any other', () => {
  const [entry] = draw([...Array<string>(200).fill(''), `\u0000${'x'.repeat(3000)}`]).skipped;
  assert.equal(entry!.text, `?${'x'.repeat(119)}`);
});

test('a slanted line under the least THICK is the thin one', () => {
  for (const thick of [0, -7]) same(draw([`line 0 0 2 1 ${thick} #f00`]), draw(['line 0 0 2 1 1 #f00']));
});

test('a given name is read in small letters, in the drawing and in the guide, where long words are cut', () => {
  const big = { ...ball, name: 'Ball', about: 'b'.repeat(400) };
  assert.deepEqual(draw(['put ball 0 0 1'], { ready: [big], own: [] }).ready, ['Ball']);
  const guide = canvasGuide({ ready: [big], own: [{ ...dot, name: 'n'.repeat(90) }] });
  assert.ok(guide.includes(`\nball (1 by 1): ${'b'.repeat(300)}\n`) && guide.includes(`\n${'n'.repeat(64)} (1 by 1)\n`));
});

test('leading blanks of a row are see-through places', () => {
  const p = draw(['sprite s a=#f00', '  a', '\ta', 'end', 'put s 0 0 1']);
  assert.deepEqual(picture(p, 0, 0, 4, 2), ['..#.', '.#..']);
  assert.deepEqual(p.own[0]!.rows, ['..a', '.a.']);
});

test('what is kept of a definition has no problem', () => {
  const p = draw(['sprite Odd a=#F00 ==#0f0 💥=#00f', 'a=zb   ', '💥', `${'💥'.repeat(31)}aaaa`, '', 'end', 'put odd 0 0 1']);
  const [kept] = p.own;
  assert.deepEqual(kept!.colors, { a: '#ff0000', '=': '#00ff00', '💥': '#0000ff' });
  assert.equal(kept!.name, 'odd');
  assert.deepEqual(kept!.rows, [`a=${'.'.repeat(30)}`, `💥${'.'.repeat(31)}`, `${'💥'.repeat(31)}a`, '.'.repeat(32)]);
  assert.deepEqual(spriteProblems(kept!, 32), []);
  assert.deepEqual([at(p, 0, 0), at(p, 1, 0), at(p, 2, 0), at(p, 0, 1), at(p, 31, 2)], [R, G, W, B, R]);
  const empty = draw(['sprite e a=#f00', '   ', 'end', 'put e 0 0 1']);
  assert.deepEqual([empty.own, empty.marks, empty.skipped], [[], 0, []]);
});

test('a bad header, no rows or a ready-made name is one entry at the header, rows and all', () => {
  const bad = [
    'sprite', 'sprite no_good a=#f00', 'sprite s', 'sprite s .=#f00', 'sprite s ab=#f00', 'sprite s a#f00', 'sprite s a=red',
    'sprite s \u0001=#f00', 'sprite s \ud800=#f00', 'sprite s a=#f00 b', 'sprite ball a=#f00', 'sprite BALL a=#f00',
  ];
  for (const header of bad) {
    const p = draw([header, 'aa', 'aa', 'end', 'rect 9 9 1 1 #00f'], { ready: [ball], own: [] });
    assert.deepEqual([p.skipped.map((s) => s.line), p.marks, at(p, 9, 9)], [[1], 1, B], JSON.stringify(header));
  }
  for (const rows of [['end'], [''], ['```', 'end']]) {
    assert.deepEqual(draw(['sprite s a=#f00', ...rows]).skipped.map((s) => s.line), [1], JSON.stringify(rows));
  }
});

test('the line after a sprite keeps its own number', () => {
  const p = draw(['sprite s a=#f00', 'a', 'end', 'wobble', 'sprite t a=#f00', 'a', '', 'wobble']);
  assert.deepEqual(p.skipped.map((s) => s.line), [4, 8]);
});

// Placing sprites

test('a command wins over a sprite of its name, which put still places', () => {
  const rect: Sprite = { name: 'rect', colors: { a: R }, rows: ['a'] };
  assert.equal(draw(['rect 1 1 1'], { ready: [], own: [rect] }).skipped.length, 1);
  assert.deepEqual(colored(draw(['put rect 1 1 1'], { ready: [], own: [rect] })), ['1,1']);
});

test('flip is read in any case, and turns each tile', () => {
  const pair: Sprite = { name: 'pair', colors: { a: R, b: B }, rows: ['ab.'] };
  const p = draw(['put PAIR 0 0 1 FLIP', 'tile pair 0 1 1 2 1 Flip'], { ready: [], own: [pair] });
  assert.deepEqual([0, 1, 2].map((x) => at(p, x, 0)), [W, B, R]);
  assert.deepEqual([0, 1, 2, 3, 4, 5].map((x) => at(p, x, 1)), [W, B, R, W, B, R]);
});

test('a tile hanging off the top left is the same tile, cut', () => {
  const four: Sprite = { name: 'q', colors: { a: R, b: B }, rows: ['ab', 'ba'] };
  const p = draw(['tile q -3 -5 2 3 3'], { ready: [], own: [four] });
  const whole = draw(['tile q 97 95 2 3 3'], { ready: [], own: [four] });
  assert.deepEqual(picture(p, 0, 0, 10, 8), picture(whole, 100, 100, 10, 8));
  assert.deepEqual(picture(p, 0, 0, 10, 8, B), picture(whole, 100, 100, 10, 8, B));
  assert.deepEqual([at(p, 9, 0), at(p, 0, 7)], [W, W]);
});

test('a sprite that shows nothing is no mark and in neither list', () => {
  const clear: Sprite = { name: 'clear', colors: {}, rows: ['aa'] };
  const p = draw(['put dot -5 0 1', 'put ball 300 0 1', 'put clear 0 0 8', 'tile dot 0 224 1 5 5'], { ready: [ball], own: [dot, clear] });
  assert.deepEqual([p.marks, p.own, p.ready, p.skipped], [0, [], [], []]);
});

test('own has one for each name, where first placed and as last placed, and a given one is the object given', () => {
  const p = draw(['put dot 0 0 1', 'sprite s a=#000', 'a', 'end', 's 1 1 1', 'sprite dot a=#00f', 'a', 'end', 'dot 2 2 1'], DOT);
  assert.deepEqual(p.own.map((s) => [s.name, s.colors.a]), [['dot', B], ['s', '#000000']]);
  assert.equal(draw(['dot 0 0 1'], DOT).own[0], dot);
});

// Given sprites

test('the first of a repeated given name wins, and one with no usable rows is as if absent', () => {
  const blue: Sprite = { name: 'dot', colors: { a: B }, rows: ['a'] };
  assert.equal(at(draw(['put dot 0 0 1'], { ready: [], own: [dot, blue] }), 0, 0), R);
  const broken = { name: 'dot', colors: { a: R }, rows: null } as unknown as Sprite;
  assert.equal(at(draw(['put dot 0 0 1'], { ready: [], own: [broken, blue] }), 0, 0), B);
  const ready = { ...ball, name: 'dot' };
  assert.equal(at(draw(['put dot 0 0 1'], { ready: [ready], own: [broken] }), 0, 0), B);
});

test('malformed given sprites never throw', () => {
  const things: unknown[] = [null, 7, 'x', {}, { name: 5 }, { name: 'a' }, { name: 'b', rows: 'aaa' }, { name: 'c', rows: [1, null] },
    { name: 'd', rows: ['a'], colors: null }, { name: 'e', rows: ['ab'], colors: { a: 'red', b: 5 } }, { name: 'f', rows: ['', ''] },
    { name: 'g', rows: ['constructor'], colors: {} }, { name: 'h', rows: ['a', 3, 'a'], colors: { a: R } }];
  const sprites = { ready: things, own: things } as unknown as Sprites;
  const p = draw(['a 0 0 1', 'b 0 0 1', 'c 0 0 1', 'd 0 0 1', 'e 0 0 1', 'f 0 0 1', 'g 0 0 1', 'h 0 0 1'], sprites);
  assert.deepEqual(colored(p), ['0,0', '0,2']);
  assert.deepEqual(p.skipped.map((s) => s.line), [1, 2, 3, 6]);
  assert.equal(typeof canvasGuide(sprites), 'string');
  for (const bad of [null, {}, { ready: 1, own: 'x' }]) {
    assert.equal(paint('bg #f00\nput a 0 0 1', bad as unknown as Sprites).skipped.length, 1);
    assert.equal(typeof canvasGuide(bad as unknown as Sprites), 'string');
  }
});

test('a given sprite is cut to 256 by 256', () => {
  const vast: Sprite = { name: 'vast', colors: { a: R, b: B }, rows: [`${'a'.repeat(256)}${'b'.repeat(100)}`, ...Array<string>(300).fill('a')] };
  assert.equal(colored(draw(['put vast -255 0 1'], { ready: [], own: [vast] }), B).length, 0);
  assert.equal(colored(draw(['put vast 0 -255 1'], { ready: [], own: [vast] })).length, 1);
  assert.equal(colored(draw(['put vast 0 -256 1'], { ready: [], own: [vast] })).length, 0);
});

// The guide and the problems

test('the guide says the bounds, and speaks of sprites only when there are some', () => {
  const guide = canvasGuide(NONE);
  for (const said of ['256 by 224', '#rgb', '1 to 32', '1 to 4', '1 to 8', '1 to 64', '3 to 40', '200 lines', '32 by 32', '1 to 24', '[flip]']) {
    assert.ok(guide.includes(said), said);
  }
  assert.doesNotMatch(guide, /Ready-made sprites|Sprites of your own/);
  const full = canvasGuide({ ready: [ball], own: [{ name: 'cup', colors: {}, rows: ['aaa', 'a'] }] });
  assert.match(full, /Ready-made sprites[^]*ball \(1 by 1\): a blue ball/);
  assert.match(full, /Sprites of your own[^]*cup \(3 by 2\)/);
  assert.doesNotMatch(canvasGuide({ ready: [], own: [{ name: 'gone', colors: {}, rows: [] }] }), /gone|Sprites of your own/);
});

const fine: Sprite = { name: 'ok', colors: { a: '#000', '💥': '#fff' }, rows: ['a💥.', ' a\t'] };

test('problems are counted by code point and at their exact edges', () => {
  assert.deepEqual(spriteProblems(fine, 3), []);
  assert.equal(spriteProblems(fine, 2).length, 1, 'a row one too long');
  assert.deepEqual(spriteProblems({ ...fine, rows: ['a', 'a', 'a'] }, 3), []);
  assert.equal(spriteProblems({ ...fine, rows: ['a', 'a', 'a', 'a'] }, 3).length, 1);
  assert.deepEqual(spriteProblems({ ...fine, name: 'Big' }, 3), []);
});

test('each problem is said once, in its own words', () => {
  const one = (sprite: unknown) => spriteProblems(sprite as Sprite, 3);
  assert.deepEqual(one({ ...fine, name: 'a b' }), ['the name must be 1 to 24 of a to z, 0 to 9 and -']);
  assert.deepEqual(one({ ...fine, rows: [] }), ['it has no rows']);
  assert.deepEqual(one({ ...fine, rows: ['aaaa', 'aaaa'] }), ['a row is longer than 3']);
  assert.deepEqual(one({ ...fine, rows: ['a', 'a', 'a', 'a'] }), ['it is taller than 3 rows']);
  assert.deepEqual(one({ ...fine, rows: ['aa', 'a'] }), ['its rows are of different lengths']);
  assert.deepEqual(one({ ...fine, rows: ['', ''] }), ['its rows are empty']);
  assert.deepEqual(one({ ...fine, rows: ['a', 'a', 'a', 'z'] }), ['it is taller than 3 rows', 'the letter "z" has no color']);
  assert.deepEqual(one({ ...fine, rows: ['aaaaz', 'aaaaaa'] }),
    ['a row is longer than 3', 'the letter "z" has no color', 'its rows are of different lengths']);
  assert.deepEqual(one({ ...fine, rows: ['zz'] }), ['the letter "z" has no color']);
  assert.deepEqual(one({ ...fine, colors: { a: '#000', b: 'x', c: 'x' }, rows: ['a'] }), ['"x" is not a color, which is #rrggbb']);
  for (const key of ['cd', '.', ' ', '', '\u0001', '\ud800']) {
    assert.deepEqual(one({ ...fine, colors: { a: '#000', [key]: '#000' }, rows: ['a'] }).length, 1, JSON.stringify(key));
  }
  for (const broken of [null, {}, { name: 'a', rows: 'a', colors: null }, { name: 'a', rows: [1], colors: {} },
    { name: 'a', rows: ['a'], colors: { a: { toString: 1, valueOf: 1 } } }]) {
    assert.ok(one(broken).length > 0, JSON.stringify(broken));
  }
});

// Hostile input and the worst cases

const quick = (what: string, source: string, sprites: Sprites = NONE, most = 1000) => {
  const began = performance.now();
  const p = paint(source, sprites);
  const took = performance.now() - began;
  assert.ok(took < most, `${what} took ${Math.round(took)} ms`);
  assert.equal(p.rgba.length, CANVAS.width * CANVAS.height * 4);
};

test('huge and hostile sources end quickly', () => {
  quick('a 20 MB line', 'rect '.repeat(4_000_000), NONE, 3000);
  quick('20 MB of blanks', `text 0 0 1 #000 none a${' '.repeat(20_000_000)}b`, NONE, 3000);
  quick('5 million lines', 'a\n'.repeat(5_000_000), NONE, 5000);
  quick('5 million empty lines', '\n'.repeat(5_000_000), NONE, 5000);
  quick('NULs and lone surrogates', '\u0000\ud800\n'.repeat(1000));
  quick('long words', Array<string>(200).fill(`rect ${'1'.repeat(3000)}x`).join('\n'));
  quick('inner blanks', Array<string>(200).fill(`sprite s a=#000\n${' '.repeat(3990)}a`).join('\n'));
});

test('200 of the costliest commands each end in under a second', () => {
  const two = (line: string) => Array<string>(200).fill(line).join('\n');
  quick('lines', two('line 0 0 255 223 32 #f00'));
  quick('long lines', two('line -1000000 -1000000 1000000 1000000 32 #f00'));
  quick('ovals', two('oval 0 0 256 224 #f00'));
  quick('polys', two(`poly #f00 ${Array.from({ length: 40 }, (_, i) => `${i % 2 ? 1000000 : -1000000} ${i * 6}`).join(' ')}`));
  quick('texts', two(`text 0 100 4 #000 #f00 ${'W'.repeat(4000)}`.slice(0, 4000)));
  const big: Sprite = { name: 'big', colors: { a: R }, rows: Array<string>(32).fill('a'.repeat(32)) };
  quick('tiles', two('tile big 0 0 1 64 64'), { ready: [], own: [big] });
  const vast = { name: 'vast', colors: { a: R }, rows: Array<string>(5000).fill('a'.repeat(100_000)) };
  quick('vast given', two('tile vast 0 0 8 64 64'), { ready: [], own: [vast] });
});
