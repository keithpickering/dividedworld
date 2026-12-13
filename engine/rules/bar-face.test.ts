import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { BAR, GLYPHS, barProblems, barWidth } from './bar-face.ts';

test('the bar is 88 by 15 with 82 of room', () => assert.deepEqual({ ...BAR }, { width: 88, height: 15, room: 82 }));

test('the glyphs are the research file, frozen, 7 rows each', () => {
  const file = JSON.parse(readFileSync(new URL('../../docs/research/2026-12-13-group-bars/bar-face-glyphs.json', import.meta.url), 'utf8'));
  assert.deepEqual(JSON.parse(JSON.stringify(GLYPHS)), file);
  assert.ok(Object.isFrozen(GLYPHS));
  for (const [k, rows] of Object.entries(GLYPHS)) {
    assert.ok(Object.isFrozen(rows), `${k} rows frozen`);
    assert.equal(rows.length, 7, k);
    assert.equal(new Set(rows.map((r) => r.length)).size, 1, k);
  }
  assert.equal(Object.keys(GLYPHS).length, 42);
});

test('barWidth measures capitals with a pixel between neighbors', () => {
  const table: [string, number | null][] = [['', 0], ['I', 1], ['A B', 12], ['member', 31], ['Personality Core', 72], ['W'.repeat(13), 77], ['W'.repeat(14), 83], ['Café', null], ['A_B', null]];
  for (const [w, want] of table) assert.equal(barWidth(w), want, w);
});

test('barProblems: 82 fits, 83 does not', () => {
  assert.deepEqual(barProblems('W'.repeat(13)), []);
  const p = barProblems('W'.repeat(14));
  assert.equal(p.length, 1);
  assert.match(p[0]!, /83 pixels wide/);
  assert.match(p[0]!, /82/);
});

test('lacking characters are quoted as written, once each, in order of first appearance', () => {
  const p = barProblems('Café_ é_x');
  assert.equal(p.length, 1);
  assert.match(p[0]!, /lacks/);
  assert.ok(p[0]!.includes('"é"') && p[0]!.includes('"_"'));
  assert.equal(p[0]!.split('"é"').length, 2);
  assert.equal(p[0]!.split('"_"').length, 2);
  assert.ok(p[0]!.indexOf('"é"') < p[0]!.indexOf('"_"'));
  assert.doesNotMatch(p[0]!, /pixels wide/);
});

test('a lacking word too long is not also measured', () => {
  const p = barProblems('é'.repeat(40));
  assert.equal(p.length, 1);
  assert.match(p[0]!, /lacks/);
});
