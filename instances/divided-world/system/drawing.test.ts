import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PNG } from 'pngjs';
import { system } from './index.ts';

/** The toy's copy of the sheet: every sprite at the same pixel, its background see-through where the sheet has white. */
const sheet = PNG.sync.read(readFileSync(new URL('../ui/adflock/toys/wiggler/wiggler-sprites.png', import.meta.url)));
const sheetAt = (x: number, y: number): string => {
  const at = (y * sheet.width + x) * 4;
  return sheet.data[at + 3] === 0 ? '#ffffff' : `#${sheet.data.subarray(at, at + 3).toString('hex')}`;
};
/** Where each sprite is cut from: its box's left and top on the sheet. */
const CORNERS: Record<string, readonly [number, number]> = {
  wiggler: [28, 118], 'wiggler-head': [28, 190], 'wiggler-head-angry': [56, 221],
  'wiggler-body': [78, 202], 'wiggler-body-angry': [108, 202], 'wiggler-foot': [130, 203],
};
const sprite = (name: string) => {
  const found = system.drawing?.sprites.find((s) => s.name === name);
  assert.ok(found, `no sprite "${name}"`);
  return found;
};
const colorAt = (name: string, x: number, y: number): string | undefined => {
  const { rows, colors } = sprite(name);
  return colors[rows[y]![x]!];
};

test('every pixel of every sprite is the sheet\'s: an opaque one its color, a see-through one white', () => {
  for (const [name, [left, top]] of Object.entries(CORNERS)) {
    const wrong: string[] = [];
    sprite(name).rows.forEach((row, y) => [...row].forEach((_, x) => {
      const want = sheetAt(left + x, top + y);
      const got = colorAt(name, x, y);
      if (got === undefined ? want !== '#ffffff' : got !== want) wrong.push(`${x},${y} is ${got ?? 'see-through'}, the sheet ${want}`);
    }));
    assert.deepEqual(wrong, [], name);
  }
});

test('the three gaps between the Wiggler\'s legs are see-through', () => {
  for (const [x, y] of [[28, 22], [37, 22], [46, 22]] as const) assert.equal(colorAt('wiggler', x, y), undefined, `${x},${y}`);
});

test('the white in the Wiggler\'s flower and in the angry eyes is kept', () => {
  // The flower is the top ten rows of each calm head's box.
  const white = (name: string, rows: number) => sprite(name).rows.slice(0, rows).some((row, y) => [...row].some((_, x) => colorAt(name, x, y) === '#ffffff'));
  assert.ok(white('wiggler', 10), 'wiggler');
  assert.ok(white('wiggler-head', 10), 'wiggler-head');
  assert.ok(white('wiggler-head-angry', 24), 'wiggler-head-angry');
});

test('nothing changes the sprites while the site runs', () => {
  assert.ok(system.drawing, 'no drawing');
  assert.ok(Object.isFrozen(system.drawing));
  assert.ok(Object.isFrozen(system.drawing.sprites[0]!.rows));
  assert.ok(Object.isFrozen(system.drawing.sprites[0]!.colors));
});

test('each of the four who post draws, in at most 400 characters', () => {
  assert.deepEqual(system.roster.map((p) => p.key).sort(), ['coolguy', 'fangame', 'ontopic', 'quality-control']);
  for (const p of system.roster) assert.ok(typeof p.draws === 'string' && p.draws.trim() !== '' && p.draws.length <= 400, `${p.key}: ${p.draws?.length}`);
});

test('each sprite with a flower on its head says so, so a persona neither adds a second nor thinks there is none', () => {
  assert.equal(sprite('wiggler-head').about, 'a calm Wiggler\'s head, with its flower, facing left');
  assert.equal(sprite('wiggler-head-angry').about, 'an angry Wiggler\'s head, red, with its flower, facing left');
});
