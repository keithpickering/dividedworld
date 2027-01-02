/** Acceptance for Task 3 of docs/plans/2027-01-02-staff-drawings-plan.md: what Divided World draws with. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { instance } from '../index.ts';
import { instanceProblems } from '../../../engine/rules/instance.ts';
import type { ReadySprite } from '../../../engine/system/canvas.ts';

const ready = (): readonly ReadySprite[] => (instance.system as unknown as { drawing?: { sprites: readonly ReadySprite[] } }).drawing?.sprites ?? [];
/** Name, width, height, see-through pixels, pure white pixels. */
const WANTED: readonly (readonly [string, number, number, number, number])[] = [
  ['wiggler', 57, 34, 935, 8],
  ['wiggler-head', 22, 24, 230, 8],
  ['wiggler-head-angry', 22, 24, 229, 33],
  ['wiggler-body', 12, 12, 24, 0],
  ['wiggler-body-angry', 12, 12, 24, 0],
  ['wiggler-foot', 14, 11, 56, 0],
];

test('3. the ready-made sprites are the six Wiggler ones, credited, with no problem', () => {
  assert.deepEqual(ready().map((s) => s.name).sort(), WANTED.map(([name]) => name).sort());
  assert.deepEqual(ready().map((s) => s.credit), Array<string>(6).fill('Wiggler sprite by Spritanium'));
  assert.deepEqual(instanceProblems(instance), []);
});

test('3. each sprite is at its size', () => {
  for (const [name, width, height] of WANTED) {
    const rows = ready().find((s) => s.name === name)?.rows ?? [];
    assert.deepEqual([rows.length, ...new Set(rows.map((r) => r.length))], [height, width], name);
  }
});

test('4. each sprite has its count of see-through and pure white pixels', () => {
  for (const [name, , , clear, white] of WANTED) {
    const s = ready().find((x) => x.name === name);
    assert.ok(s, name);
    const pixels = s.rows.flatMap((r) => [...r]);
    const color = (c: string) => (Object.hasOwn(s.colors, c) ? s.colors[c]!.toLowerCase() : undefined);
    assert.deepEqual([pixels.filter((c) => color(c) === undefined).length, pixels.filter((c) => color(c) === '#ffffff' || color(c) === '#fff').length], [clear, white], name);
  }
});

test('5. FanGaME, coolguy2003, QC-1000 and ONTOPIC 5.0 each draw', () => {
  for (const key of ['fangame', 'coolguy', 'quality-control', 'ontopic']) {
    const draws = (instance.system.roster.find((p) => p.key === key) as unknown as { draws?: unknown } | undefined)?.draws;
    assert.ok(typeof draws === 'string' && draws.trim() !== '', key);
  }
});
