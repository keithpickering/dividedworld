/**
 * The mesh reader and the rig (docs/plans/2026-12-13-steel-chair-solids-plan.md, Task 1): the builder's own cases beside the acceptance pack.
 */
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { piecesFor } from './chair.ts';
import { positionOf, readMeshes, rigOf, UNIT, VERTEX_BYTES } from './mesh.ts';
import type { ThrownObject } from './objects.ts';

const OBJECTS_ALL: ThrownObject[] = ['chair', 'can', 'ladder', 'extinguisher'];

function file(over: Record<string, unknown> = {}, bytes?: ArrayBuffer): { index: unknown; bytes: ArrayBuffer } {
  const index = { version: 1, vertices: 1, indices: 3, materials: ['a'], under: [[0, 0.5]], parts: { p: { first: 0, count: 3, wrap: 'flat', box: [1, 2], map: null } }, ...over };
  const buffer = bytes ?? new ArrayBuffer(VERTEX_BYTES + 6);
  return { index, bytes: buffer };
}
const fails = (index: unknown, bytes: ArrayBuffer, word: string) => assert.throws(() => readMeshes(index, bytes), (e: Error) => e instanceof Error && e.message.includes(word));

describe('readMeshes', () => {
  test('reads a one-vertex file and its position', () => {
    const { index, bytes } = file();
    new DataView(bytes).setInt16(0, 512, true);
    new DataView(bytes).setInt16(2, -128, true);
    const m = readMeshes(index, bytes);
    assert.equal(m.vertexCount, 1);
    assert.deepEqual(positionOf(m, 0), [512 / UNIT, -0.5, 0]);
    assert.deepEqual([...m.indices], [0, 0, 0]);
    assert.deepEqual([...m.parts.keys()], ['p']);
  });
  test('an empty file is good', () => {
    const m = readMeshes({ version: 1, vertices: 0, indices: 0, materials: [], under: [], parts: {} }, new ArrayBuffer(0));
    assert.equal(m.parts.size, 0);
  });
  test('each error word', () => {
    const { bytes } = file();
    fails(null, bytes, 'version');
    fails(file({ version: 2 }).index, bytes, 'version');
    fails(file({ vertices: 2 }).index, bytes, 'length');
    fails(file({ materials: [1] }).index, bytes, 'materials');
    fails(file({ under: [[1, 0]] }).index, bytes, 'under');
    fails(file({ under: [[0, 2]] }).index, bytes, 'under');
    fails(file({ parts: { p: { first: 0, count: 4, wrap: 'flat', box: [1, 2], map: null } } }).index, bytes, 'part');
    fails(file({ parts: { p: { first: 0, count: 3, wrap: 'flat', box: [1, 2] } } }).index, bytes, 'part');
    fails(file({ parts: [] }).index, bytes, 'part');
    const bad = file().bytes;
    new DataView(bad).setUint16(VERTEX_BYTES, 1, true);
    fails(file().index, bad, 'index');
    const mat = file().bytes;
    new DataView(mat).setUint8(9, 3);
    fails(file().index, mat, 'material');
  });
  test('a count that is not a whole number of vertices or indices is a length error, even where the bytes add up to it', () => {
    /* 1.5 vertices * 12 + 3 indices * 2 = 24 bytes; 1 vertex * 12 + 1.5 indices * 2 = 15 bytes */
    fails(file({ vertices: 1.5 }, new ArrayBuffer(24)).index, new ArrayBuffer(24), 'length');
    fails(file({ indices: 1.5 }, new ArrayBuffer(15)).index, new ArrayBuffer(15), 'length');
    fails(file({ vertices: -1, indices: 6 }, new ArrayBuffer(0)).index, new ArrayBuffer(0), 'length');
  });
  test('a box or a map holds finite numbers only', () => {
    const { bytes } = file();
    fails(file({ parts: { p: { first: 0, count: 3, wrap: 'flat', box: [Infinity, 2], map: null } } }).index, bytes, 'part');
    fails(file({ parts: { p: { first: 0, count: 3, wrap: 'flat', box: [1, NaN], map: null } } }).index, bytes, 'part');
    fails(file({ parts: { p: { first: 0, count: 3, wrap: 'flat', box: ['1', 2], map: null } } }).index, bytes, 'part');
    fails(file({ parts: { p: { first: 0, count: 3, wrap: 'flat', box: [1, 2], map: [0, 0, 1, Infinity] } } }).index, bytes, 'part');
  });
  test('a part of count 0 at the end of indices is good', () => {
    const { index, bytes } = file({ parts: { p: { first: 3, count: 0, wrap: 'round', box: [0, 2], map: [0, 0, 1, 1] } } });
    assert.equal(readMeshes(index, bytes).parts.get('p')!.count, 0);
  });
  test('positionOf rejects a bad vertex', () => {
    const m = readMeshes(file().index, file().bytes);
    assert.throws(() => positionOf(m, 1), RangeError);
    assert.throws(() => positionOf(m, 0.5), RangeError);
    assert.throws(() => positionOf(m, -1), RangeError);
    assert.throws(() => positionOf(m, 1), (e: Error) => e instanceof RangeError && e.message === 'no vertex 1');
    assert.throws(() => positionOf(m, -1), (e: Error) => e.message === 'no vertex -1');
    assert.doesNotThrow(() => positionOf(m, 0));
  });
});

describe('rigOf', () => {
  test('the table', () => {
    assert.deepEqual(rigOf('chair', true).map((r) => [r.part, r.piece]), [['chair-back', null], ['chair-seat', 'seat'], ['chair-rear', 'rear']]);
    assert.equal(rigOf('ladder', false).length, 7);
    assert.deepEqual(rigOf('can', true).map((r) => r.lid), [false, true]);
    assert.equal(rigOf('can', false).length, 1);
    assert.deepEqual(rigOf('extinguisher', true).map((r) => r.part), ['ext-body']);
  });
  test('every piece exists at every fold, and the array is cached', () => {
    for (const o of OBJECTS_ALL) for (const lid of [true, false]) {
      assert.equal(rigOf(o, lid), rigOf(o, lid));
      for (const fold of [0, 0.25, 0.5, 1]) {
        const names = new Set(piecesFor(o, fold, lid).map((p) => p.name));
        for (const r of rigOf(o, lid)) if (r.piece !== null) assert.ok(names.has(r.piece), `${o} ${r.piece}`);
      }
    }
  });
});
