/** Acceptance for Task 2 of docs/plans/2027-01-02-staff-drawings-plan.md: the canvas. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CANVAS, canvasGuide, paint, spriteProblems, type Painted, type ReadySprite, type Sprite, type Sprites } from './canvas.ts';

const NONE: Sprites = { ready: [], own: [] };
const draw = (lines: readonly string[], sprites: Sprites = NONE) => paint(lines.join('\n'), sprites);
const at = (p: Painted, x: number, y: number) => {
  const i = (y * 256 + x) * 4;
  return `#${[...p.rgba.subarray(i, i + 3)].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
};
const W = '#ffffff', R = '#ff0000', G = '#00ff00', B = '#0000ff', K = '#000000';
/** Every pixel that is not `ground`. */
function marked(p: Painted, ground = W): [number, number][] {
  const out: [number, number][] = [];
  for (let y = 0; y < 224; y++) for (let x = 0; x < 256; x++) if (at(p, x, y) !== ground) out.push([x, y]);
  return out;
}
function bounds(points: readonly [number, number][]) {
  const xs = points.map((q) => q[0]), ys = points.map((q) => q[1]);
  return { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) };
}
const block = (x: number, y: number, w: number, h: number) => ({ count: w * h, left: x, right: x + w - 1, top: y, bottom: y + h - 1 });
const shape = (points: readonly [number, number][]) => ({ count: points.length, ...bounds(points) });
const dot: Sprite = { name: 'dot', colors: { a: '#ff0000' }, rows: ['a'] };
const pair: Sprite = { name: 'pair', colors: { a: '#ff0000', b: '#0000ff' }, rows: ['ab'] };
const ball: ReadySprite = { name: 'ball', colors: { a: '#0000ff' }, rows: ['a'], about: 'a blue ball' };
const same = (a: Painted, b: Painted) => assert.ok(Buffer.from(a.rgba).equals(Buffer.from(b.rgba)), 'the two pictures differ');

test('1. an empty drawing is white and opaque, width by height by 4 bytes', () => {
  const p = draw([]);
  assert.equal(p.rgba.length, CANVAS.width * CANVAS.height * 4);
  assert.ok(p.rgba.every((v) => v === 255));
});

test('1. commands are drawn in order from the top left, later ones on top', () => {
  const p = draw(['rect 0 0 10 10 #f00', 'rect 5 0 10 10 #00f']);
  assert.deepEqual([at(p, 0, 0), at(p, 4, 9), at(p, 5, 0), at(p, 14, 9), at(p, 15, 0)], [R, R, B, B, W]);
});

test('1. a command name may be in any case', () => {
  assert.equal(at(draw(['RECT 0 0 2 2 #f00']), 1, 1), R);
  assert.equal(at(draw(['Bg #f00']), 200, 200), R);
});

test('1. numbers may be negative or have decimals, which are rounded', () => {
  assert.deepEqual(shape(marked(draw(['rect -2 -3 5 6 #f00']))), block(0, 0, 3, 3));
  assert.deepEqual(shape(marked(draw(['rect 2.4 3.6 4.6 2.4 #f00']))), block(2, 4, 5, 2));
});

test('2. bg fills the canvas', () => {
  assert.equal(marked(draw(['bg #f00']), R).length, 0);
});

test('2. rect fills exactly its pixels', () => {
  assert.deepEqual(shape(marked(draw(['rect 10 20 5 4 #f00']))), block(10, 20, 5, 4));
});

test('2. box draws its outline alone, one pixel thick', () => {
  const p = draw(['box 10 20 5 4 #f00']);
  assert.deepEqual(shape(marked(p)), { ...block(10, 20, 5, 4), count: 14 });
  assert.deepEqual([at(p, 11, 21), at(p, 13, 22)], [W, W]);
});

test('3. an oval fills its middle, leaves its corners and touches all four sides', () => {
  for (const size of [8, 40]) {
    const p = draw([`oval 20 30 ${size} ${size} #f00`]);
    const far = size - 1;
    assert.equal(at(p, 20 + size / 2, 30 + size / 2), R, 'the middle');
    assert.deepEqual([at(p, 20, 30), at(p, 20 + far, 30), at(p, 20, 30 + far), at(p, 20 + far, 30 + far)], [W, W, W, W], 'the corners');
    assert.deepEqual(bounds(marked(p)), { left: 20, right: 20 + far, top: 30, bottom: 30 + far });
  }
});

test('4. a line colors its ends and what lies between', () => {
  const p = draw(['line 10 10 50 50 1 #f00']);
  assert.deepEqual([at(p, 10, 10), at(p, 30, 30), at(p, 50, 50), at(p, 50, 10)], [R, R, R, W]);
});

test('4, 11. a line is as thick as THICK, from 1 to 32', () => {
  const across = (thick: number) => marked(draw([`line 50 100 150 100 ${thick} #f00`])).filter(([x]) => x === 100).length;
  assert.equal(across(1), 1);
  assert.equal(across(0), 1, 'under the bounds');
  assert.ok(Math.abs(across(8) - 8) <= 1, `8 thick covered ${across(8)}`);
  assert.equal(across(100), across(32), 'over the bounds');
  assert.ok(Math.abs(across(32) - 32) <= 1, `32 thick covered ${across(32)}`);
});

test('4. poly fills a shape of three corners and of 40', () => {
  const p = draw(['poly #f00 10 10 50 10 10 50']);
  assert.deepEqual([at(p, 15, 15), at(p, 30, 15), at(p, 45, 45)], [R, R, W]);
  const corners = Array.from({ length: 40 }, (_, i) => `${Math.round(100 + 40 * Math.cos((i / 40) * 2 * Math.PI))} ${Math.round(100 + 40 * Math.sin((i / 40) * 2 * Math.PI))}`);
  const round = draw([`poly #00f ${corners.join(' ')}`]);
  assert.deepEqual([at(round, 100, 100), at(round, 130, 100), at(round, 145, 100), at(round, 65, 65)], [B, B, W, W]);
  assert.deepEqual(round.skipped, []);
});

test('5. every letter stays inside its cell of 6 by 11, times SIZE', () => {
  for (const size of [1, 2, 4]) {
    for (const word of ['W', 'g', '@', 'Mj']) {
      const found = marked(draw([`text 40 50 ${size} #000 none ${word}`]));
      assert.ok(found.length > 0, `${word} at ${size} drew nothing`);
      const b = bounds(found);
      assert.ok(b.right - b.left < 6 * size * word.length && b.bottom - b.top < 11 * size, `${word} at ${size}: ${JSON.stringify(b)}`);
    }
  }
});

test('5, 11. SIZE makes the letters larger, and is from 1 to 4', () => {
  const width = (size: number) => { const b = bounds(marked(draw([`text 40 50 ${size} #000 none MMM`]))); return b.right - b.left; };
  assert.ok(width(2) > width(1) && width(4) > width(2));
  same(draw(['text 40 50 9 #000 none A']), draw(['text 40 50 4 #000 none A']));
  same(draw(['text 40 50 0 #000 none A']), draw(['text 40 50 1 #000 none A']));
});

test('5. an outline is around the letters and under them, within SIZE of the cell', () => {
  const plain = draw(['text 40 50 2 #000 none A']);
  const lined = draw(['text 40 50 2 #000 #f00 A']);
  for (const [x, y] of marked(plain)) assert.equal(at(lined, x, y), K, `the letter at ${x},${y}`);
  const red = marked(lined).filter(([x, y]) => at(lined, x, y) === R);
  assert.ok(red.length > 0, 'no outline');
  const b = bounds(marked(lined));
  assert.ok(b.right - b.left < 6 * 2 + 4 && b.bottom - b.top < 11 * 2 + 4, JSON.stringify(b));
});

test('5. curly quotes and long dashes are drawn as plain ones', () => {
  for (const [curly, plain] of [['‘', "'"], ['’', "'"], ['“', '"'], ['”', '"'], ['–', '-'], ['—', '-']]) {
    const line = (c: string) => draw([`text 40 50 2 #000 none a${c}b`]);
    same(line(curly!), line(plain!));
  }
});

test('5. any other character outside printable ASCII is drawn as ?', () => {
  for (const c of ['é', '✓']) same(draw([`text 40 50 2 #000 none a${c}b`]), draw(['text 40 50 2 #000 none a?b']));
});

test('6. a color is #rrggbb or #rgb, in any case', () => {
  for (const color of ['#ff0000', '#FF0000', '#f00', '#F00', '#Ff0000']) assert.equal(at(draw([`bg ${color}`]), 5, 5), R, color);
});

test('6, 12. anything else is no color, and the line is skipped', () => {
  for (const color of ['red', '#ff00', 'ff0000', '#gg0000']) {
    const p = draw([`rect 0 0 5 5 ${color}`]);
    assert.deepEqual(p.skipped.map((s) => s.line), [1], color);
    assert.equal(at(p, 0, 0), W, color);
  }
});

test('7, 8. a sprite is the rows after its first line until end, and a short row is see-through at its end', () => {
  const p = draw(['bg #00f', 'sprite s a=#f00 b=#0f0', 'ab', 'a', 'end', 'put s 10 10 1']);
  assert.deepEqual([at(p, 10, 10), at(p, 11, 10), at(p, 10, 11), at(p, 11, 11)], [R, G, R, B]);
  assert.deepEqual(p.skipped, []);
});

test('7. without end a sprite ends at a blank line', () => {
  const p = draw(['sprite s a=#f00', 'aa', '', 'rect 50 50 1 1 #00f', 'put s 10 10 1']);
  assert.deepEqual([at(p, 10, 10), at(p, 10, 11), at(p, 50, 50)], [R, W, B]);
});

test('7. without end a sprite ends after 32 rows', () => {
  const p = draw(['sprite s a=#f00', ...Array<string>(32).fill('a'), 'rect 50 50 1 1 #00f', 'put s 10 10 1']);
  assert.deepEqual([at(p, 50, 50), at(p, 10, 41), at(p, 10, 42)], [B, R, W]);
  assert.deepEqual(p.skipped, []);
});

test('7. what is over 32 by 32 is cut and not skipped', () => {
  const p = draw(['sprite s a=#f00', ...Array<string>(36).fill('a'.repeat(40)), 'end', 'put s 10 10 1']);
  assert.deepEqual(shape(marked(p)), block(10, 10, 32, 32));
  assert.deepEqual(p.skipped, []);
});

test('7. a name is 1 to 24 characters, and a capital is read as small', () => {
  const long = 'n'.repeat(24);
  const p = draw([`sprite ${long} a=#f00`, 'a', 'end', 'sprite Big-2 a=#00f', 'a', 'end', `put ${long} 1 1 1`, 'put big-2 3 3 1', 'put BIG-2 5 5 1']);
  assert.deepEqual([at(p, 1, 1), at(p, 3, 3), at(p, 5, 5)], [R, B, B]);
  assert.deepEqual(p.skipped, []);
});

test('7, 12. a name of 25 characters is skipped', () => {
  const p = draw([`sprite ${'n'.repeat(25)} a=#f00`, 'a', 'end']);
  assert.equal(p.skipped[0]?.line, 1);
});

test('8. put draws each pixel SCALE by SCALE, and see-through pixels leave what is under', () => {
  const s: Sprite = { name: 's', colors: { a: '#ff0000' }, rows: ['a.a'] };
  const p = draw(['bg #00f', 'put s 10 20 3'], { ready: [], own: [s] });
  assert.deepEqual(shape(marked(p, B)), { count: 18, left: 10, right: 18, top: 20, bottom: 22 });
  assert.equal(at(p, 13, 21), B);
});

test('8, 11. SCALE is from 1 to 8', () => {
  const sprites: Sprites = { ready: [], own: [dot] };
  assert.deepEqual(shape(marked(draw(['put dot 10 10 20'], sprites))), block(10, 10, 8, 8));
  assert.deepEqual(shape(marked(draw(['put dot 10 10 0'], sprites))), block(10, 10, 1, 1));
});

test('8. flip turns it left to right', () => {
  const p = draw(['put pair 10 10 2 flip'], { ready: [], own: [pair] });
  assert.deepEqual([at(p, 10, 10), at(p, 12, 10)], [B, R]);
});

test('8. a line that begins with a sprite name is a put', () => {
  const sprites: Sprites = { ready: [ball], own: [pair] };
  same(draw(['pair 10 10 2 flip', 'ball 30 30 4'], sprites), draw(['put pair 10 10 2 flip', 'put ball 30 30 4'], sprites));
});

test('9. tile draws a sprite edge to edge in columns and rows', () => {
  const p = draw(['tile pair 10 20 2 3 2'], { ready: [], own: [pair] });
  assert.deepEqual(shape(marked(p)), block(10, 20, 12, 4));
  assert.deepEqual([10, 12, 14, 16, 18, 20].map((x) => at(p, x, 22)), [R, B, R, B, R, B]);
});

test('9. tile may flip', () => {
  const p = draw(['tile pair 10 20 1 2 1 flip'], { ready: [], own: [pair] });
  assert.deepEqual([10, 11, 12, 13].map((x) => at(p, x, 20)), [B, R, B, R]);
});

test('9, 11. COLUMNS and ROWS are from 1 to 64', () => {
  const sprites: Sprites = { ready: [], own: [dot] };
  assert.deepEqual(shape(marked(draw(['tile dot 0 0 1 100 100'], sprites))), block(0, 0, 64, 64));
  assert.deepEqual(shape(marked(draw(['tile dot 0 0 1 0 -5'], sprites))), block(0, 0, 1, 1));
});

test('10. a name is looked for in the source so far, then own, then ready', () => {
  const ready: ReadySprite = { name: 'x', colors: { a: '#ff0000' }, rows: ['a'], about: 'x' };
  const own: Sprite = { name: 'x', colors: { a: '#00ff00' }, rows: ['a'] };
  assert.equal(at(draw(['put x 1 1 1'], { ready: [ready], own: [own] }), 1, 1), G, 'own before ready');
  const p = draw(['put x 1 1 1', 'sprite x a=#00f', 'a', 'end', 'put x 5 5 1'], { ready: [], own: [own] });
  assert.deepEqual([at(p, 1, 1), at(p, 5, 5)], [G, B], 'a definition counts from its line on');
});

test('10. a definition that takes a ready-made name is skipped, rows and all, as one entry', () => {
  const p = draw(['sprite ball a=#f00', 'aa', 'aa', 'end', 'put ball 10 10 1'], { ready: [ball], own: [] });
  assert.deepEqual(p.skipped.map((s) => s.line), [1]);
  assert.deepEqual([at(p, 10, 10), at(p, 11, 10)], [B, W]);
  assert.deepEqual(p.own, []);
});

test('12. a line that cannot be read is skipped with its number, text and why, and the rest is drawn', () => {
  const p = draw(['rect 0 0 2 2 #f00', 'wobble 1 2 3', 'rect 4 0 2 2 #00f', 'rect 1']);
  assert.deepEqual(p.skipped.map((s) => [s.line, s.text]), [[2, 'wobble 1 2 3'], [4, 'rect 1']]);
  assert.ok(p.skipped.every((s) => s.why.trim() !== ''));
  assert.deepEqual([at(p, 0, 0), at(p, 4, 0)], [R, B]);
});

test('12. the text of a skipped line is at most 120 characters', () => {
  const line = `wobble ${'x'.repeat(500)}`;
  const [s] = draw([line]).skipped;
  assert.ok(s !== undefined && s.text.length <= 120 && s.text.startsWith('wobble x'), JSON.stringify(s));
});

test('12. blank lines and lines of three backquotes are passed over', () => {
  const p = draw(['```text', '', '   ', 'bg #f00', '```']);
  assert.deepEqual(p.skipped, []);
  assert.equal(at(p, 0, 0), R);
});

test('12. at most 200 lines are read, and what follows is one entry', () => {
  const p = draw([...Array<string>(199).fill('rect 0 0 1 1 #000'), 'rect 20 20 2 2 #00f', ...Array<string>(5).fill('rect 50 50 2 2 #f00')]);
  assert.deepEqual([at(p, 20, 20), at(p, 50, 50)], [B, W]);
  assert.equal(p.skipped.length, 1);
});

test('12. rows of sprites count among the 200 lines', () => {
  const p = draw(['sprite s a=#000', ...Array<string>(30).fill('a'), 'end', ...Array<string>(168).fill('rect 0 0 1 1 #000'), 'rect 50 50 2 2 #f00']);
  assert.equal(at(p, 50, 50), W);
});

test('13. paint never throws, for any string', () => {
  const odd = ['', '\u0000\u0001', 'sprite', 'sprite x', 'sprite x a=', 'put', 'put nobody 0 0 1', 'tile', 'text', 'text 0 0 1 #000 none', 'poly', 'poly #000 1 2', 'rect a b c d e', 'bg', 'end',
    'rect NaN Infinity -Infinity 1e999 #000', '💥'.repeat(1000), `rect ${'9'.repeat(400)} 0 1 1 #000`, 'x'.repeat(200_000), '\n'.repeat(10_000), '__proto__ 1 2 3', 'constructor', 'sprite toString a=#000\na\nend\ntoString 1 1 1'];
  for (const source of odd) assert.equal(paint(source, NONE).rgba.length, 256 * 224 * 4, JSON.stringify(source.slice(0, 40)));
});

const inASecond = (what: string, source: string, sprites: Sprites = NONE) => {
  const began = performance.now();
  paint(source, sprites);
  const took = performance.now() - began;
  assert.ok(took < 1000, `${what} took ${Math.round(took)} ms`);
};

test('13. 200 lines that each cover the canvas are painted in under a second', () => {
  inASecond('rects', Array<string>(200).fill('rect 0 0 256 224 #f00').join('\n'));
  inASecond('huge ovals', Array<string>(200).fill('oval -100000 -100000 999999 999999 #f00').join('\n'));
  inASecond('long thick lines', Array<string>(200).fill('line -999999999 -999999999 999999999 999999999 32 #f00').join('\n'));
  inASecond('huge shapes', Array<string>(200).fill(`poly #f00 ${Array.from({ length: 20 }, () => '-999999 -999999 999999 999999').join(' ')}`).join('\n'));
});

test('13. 200 tiles of a 32 by 32 sprite, 64 by 64 at scale 8, are painted in under a second', () => {
  const big: Sprite = { name: 'big', colors: { a: '#ff0000' }, rows: Array<string>(32).fill('a'.repeat(32)) };
  inASecond('tiles', Array<string>(200).fill('tile big 0 0 8 64 64').join('\n'), { ready: [], own: [big] });
  inASecond('tiles from far off', Array<string>(200).fill('tile big -16000 -16000 8 64 64').join('\n'), { ready: [], own: [big] });
});

test('marks counts the commands that drew something, not bg or definitions', () => {
  const p = draw(['bg #000', 'sprite s a=#f00', 'a', 'end', 'put s 1 1 1', 'rect 5 5 2 2 #f00', 'rect 900 900 2 2 #f00', 'wobble']);
  assert.equal(p.marks, 2);
});

test('own and ready list the sprites placed, each once, in the order first placed', () => {
  const cup: ReadySprite = { name: 'cup', colors: { a: '#000000' }, rows: ['a'], about: 'a cup' };
  const unused: Sprite = { name: 'unused', colors: { a: '#000000' }, rows: ['a'] };
  const p = draw(['sprite new a=#000', 'a', 'end', 'sprite idle a=#000', 'a', 'end', 'put cup 1 1 1', 'put pair 2 2 1', 'put new 3 3 1', 'tile ball 4 4 1 2 2', 'put pair 5 5 1', 'put cup 6 6 1'],
    { ready: [ball, cup], own: [unused, pair] });
  assert.deepEqual(p.own.map((s) => s.name), ['pair', 'new']);
  assert.deepEqual(p.ready, ['cup', 'ball']);
});

test('a sprite given back in own draws as the source that defined it did', () => {
  const first = draw(['sprite s a=#f00 b=#00f', 'ab.', 'b', '.aa', 'end', 'put s 10 10 3']);
  same(draw(['put s 10 10 3'], { ready: [], own: first.own }), first);
});

test('14. the guide names every command', () => {
  const guide = canvasGuide(NONE);
  for (const command of ['bg', 'rect', 'box', 'oval', 'line', 'poly', 'text', 'sprite', 'put', 'tile']) assert.match(guide, new RegExp(`\\b${command}\\b`, 'i'), command);
});

test('14. the guide names every sprite with its size, a ready one with what it is, and never a credit', () => {
  const ready: ReadySprite = { name: 'zeppelin', colors: { a: '#000000' }, rows: Array<string>(17).fill('a'.repeat(23)), about: 'a silver airship seen from the side', credit: 'Airship by Quillon' };
  const own: Sprite = { name: 'teapot', colors: { a: '#000000' }, rows: Array<string>(19).fill('a'.repeat(29)) };
  const guide = canvasGuide({ ready: [ready], own: [own] });
  for (const word of ['zeppelin', 'a silver airship seen from the side', 'teapot']) assert.ok(guide.includes(word), word);
  for (const size of [23, 17, 29, 19]) assert.match(guide, new RegExp(`(?<!\\d)${size}(?!\\d)`), `${size}`);
  assert.ok(!guide.includes('Quillon'), 'the credit');
});

const good: Sprite = { name: 'ok-1', colors: { a: '#fff', b: '#A0b0C0' }, rows: ['a.b', 'b a'] };

test('15. a good sprite has no problem, at the largest size too', () => {
  assert.deepEqual(spriteProblems(good, 3), []);
  assert.deepEqual(spriteProblems({ name: 'n'.repeat(24), colors: { a: '#000' }, rows: Array<string>(5).fill('aaaaa') }, 5), []);
});

test('15. each thing wrong with a sprite is named', () => {
  const bad: Record<string, Sprite> = {
    'an empty name': { ...good, name: '' },
    'a name with a blank': { ...good, name: 'no good' },
    'a long name': { ...good, name: 'n'.repeat(25) },
    'no rows': { ...good, rows: [] },
    'a long row': { ...good, rows: ['aaaa', 'aaaa'] },
    'a tall sprite': { ...good, rows: ['a', 'a', 'a', 'a'] },
    'uneven rows': { ...good, rows: ['aaa', 'aa'] },
    'a letter with no color': { ...good, rows: ['aaz'] },
    'a bad color': { ...good, colors: { a: '#fff', b: 'blue' } },
    'a key of two characters': { ...good, colors: { ...good.colors, cd: '#000' } },
  };
  for (const [what, sprite] of Object.entries(bad)) {
    const said = spriteProblems(sprite, 3);
    assert.ok(said.length > 0 && said.every((s) => s.trim() !== ''), what);
  }
});
