/**
 * Acceptance (the Steel Chair solids plan, Task 1): reading the mesh index and bytes, the positions of vertices, and the rig that hangs
 * each part on a piece.
 *
 *   node --experimental-strip-types --no-warnings=ExperimentalWarning --test instances/divided-world/ui/steel-chair/mesh.read.acceptance.test.ts
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { piecesFor } from './chair.ts';
import { UNIT, VERTEX_BYTES, positionOf, readMeshes, rigOf } from './mesh.ts';
import type { ThrownObject } from './objects.ts';

type Vertex = { pos: [number, number, number]; normal?: [number, number, number]; material?: number; shade?: number };
interface Part { first: number; count: number; wrap: string; box: unknown; map: unknown }

/** A good file, as plain data: the index (a JSON value) and the bytes. Each test breaks one thing. */
function good(): { index: Record<string, unknown>; vertices: Vertex[]; indices: number[]; parts: Record<string, Part>; materials: string[]; under: unknown[] } {
  return {
    index: {},
    materials: ['steel', 'paint'],
    under: [[0, 0], [0, 0.75]],
    vertices: [
      { pos: [0, 0, 0], normal: [0, 0, 127], material: 0, shade: 255 },
      { pos: [256, 0, 0], normal: [0, 127, 0], material: 1, shade: 200 },
      { pos: [0, -512, 25], normal: [-127, 0, 0], material: 1, shade: 10 },
      { pos: [-32768, 32767, -1], normal: [-128, 127, 5], material: 0, shade: 0 },
      { pos: [100, 200, -300], material: 1, shade: 128 },
    ],
    indices: [0, 1, 2, 2, 3, 4, 4, 0, 1],
    parts: {
      zeta: { first: 0, count: 6, wrap: 'flat', box: [40, 12.5], map: [0, 0.25, 0.5, 0.75] },
      alpha: { first: 6, count: 3, wrap: 'round', box: [0, 30], map: null },
    },
  };
}
type Good = ReturnType<typeof good>;

function indexOf(g: Good): Record<string, unknown> {
  return { version: 1, vertices: g.vertices.length, indices: g.indices.length, materials: g.materials, under: g.under, parts: g.parts };
}
function bytesOf(g: Good): ArrayBuffer {
  const out = new ArrayBuffer(g.vertices.length * VERTEX_BYTES + g.indices.length * 2);
  const view = new DataView(out);
  g.vertices.forEach((v, i) => {
    const at = i * VERTEX_BYTES;
    view.setInt16(at, v.pos[0], true); view.setInt16(at + 2, v.pos[1], true); view.setInt16(at + 4, v.pos[2], true);
    const n = v.normal ?? [0, 0, 0];
    view.setInt8(at + 6, n[0]); view.setInt8(at + 7, n[1]); view.setInt8(at + 8, n[2]);
    view.setUint8(at + 9, v.material ?? 0);
    view.setUint8(at + 10, v.shade ?? 255);
    view.setUint8(at + 11, 0);
  });
  g.indices.forEach((x, i) => view.setUint16(g.vertices.length * VERTEX_BYTES + i * 2, x, true));
  return out;
}
/** Through JSON, as the file is read from disk. */
const asJson = (v: unknown): unknown => JSON.parse(JSON.stringify(v));
function read(mutate?: (index: Record<string, unknown>, g: Good) => void, bytes?: (g: Good) => ArrayBuffer) {
  const g = good();
  const index = indexOf(g);
  mutate?.(index, g);
  return readMeshes(asJson(index), (bytes ?? bytesOf)(g));
}
function throwsWith(word: string, run: () => unknown, what: string): void {
  assert.throws(run, (e: unknown) => e instanceof Error && e.message.includes(word), `${what}: expected an Error whose message contains "${word}"`);
}

/* ---------- a good file ---------- */

test('readMeshes returns the materials, the under table and the counts of a good file', () => {
  const m = read();
  assert.deepEqual([...m.materials], ['steel', 'paint']);
  assert.deepEqual(m.under.map((u) => [...u]), [[0, 0], [0, 0.75]]);
  assert.equal(m.vertexCount, 5);
  assert.equal(VERTEX_BYTES, 12);
  assert.equal(UNIT, 256);
  assert.equal(m.vertices.byteLength, 5 * VERTEX_BYTES);
  assert.equal(m.indices.length, 9);
});

test('readMeshes returns the parts in the index\'s order, each as the index gave it', () => {
  const m = read();
  assert.deepEqual([...m.parts.keys()], ['zeta', 'alpha']);
  const zeta = m.parts.get('zeta')!;
  assert.equal(zeta.name, 'zeta');
  assert.equal(zeta.first, 0);
  assert.equal(zeta.count, 6);
  assert.equal(zeta.wrap, 'flat');
  assert.deepEqual([...zeta.box], [40, 12.5]);
  assert.deepEqual([...zeta.map!], [0, 0.25, 0.5, 0.75]);
  const alpha = m.parts.get('alpha')!;
  assert.equal(alpha.name, 'alpha');
  assert.equal(alpha.first, 6);
  assert.equal(alpha.count, 3);
  assert.equal(alpha.wrap, 'round');
  assert.deepEqual([...alpha.box], [0, 30]);
  assert.equal(alpha.map, null);
});

test('readMeshes: the indices hold the numbers of the bytes', () => {
  const m = read();
  assert.ok(m.indices instanceof Uint16Array);
  assert.deepEqual([...m.indices], [0, 1, 2, 2, 3, 4, 4, 0, 1]);
});

test('readMeshes: the vertex block holds the bytes of the file, byte for byte', () => {
  const g = good();
  const bytes = bytesOf(g);
  const m = readMeshes(asJson(indexOf(g)), bytes);
  assert.deepEqual([...new Uint8Array(m.vertices)], [...new Uint8Array(bytes, 0, 5 * VERTEX_BYTES)]);
});

test('readMeshes: a file of no vertices, no indices and no parts is a good file', () => {
  const m = readMeshes({ version: 1, vertices: 0, indices: 0, materials: [], under: [], parts: {} }, new ArrayBuffer(0));
  assert.equal(m.vertexCount, 0);
  assert.equal(m.parts.size, 0);
  assert.equal(m.indices.length, 0);
  assert.equal(m.vertices.byteLength, 0);
});

test('readMeshes: a part may be empty (count 0 at the end of the indices)', () => {
  const m = read((index) => { index.parts = { empty: { first: 9, count: 0, wrap: 'flat', box: [0, 0], map: null } }; });
  assert.equal(m.parts.get('empty')!.count, 0);
});

test('readMeshes: the map fractions 0 and 1 and the under numbers 0 and 1 are in range', () => {
  const m = read((index) => {
    index.under = [[1, 1], [0, 0]];
    index.parts = { edge: { first: 0, count: 3, wrap: 'flat', box: [1, 1], map: [0, 0, 1, 1] } };
  });
  assert.deepEqual([...m.parts.get('edge')!.map!], [0, 0, 1, 1]);
  assert.deepEqual(m.under.map((u) => [...u]), [[1, 1], [0, 0]]);
});

/* ---------- positionOf ---------- */

test('positionOf is the vertex\'s three int16 divided by 256', () => {
  const m = read();
  assert.deepEqual(positionOf(m, 0), [0, 0, 0]);
  assert.deepEqual(positionOf(m, 1), [1, 0, 0]);
  assert.deepEqual(positionOf(m, 2), [0, -2, 25 / 256]);
  assert.deepEqual(positionOf(m, 3), [-128, 32767 / 256, -1 / 256]);
  assert.deepEqual(positionOf(m, 4), [100 / 256, 200 / 256, -300 / 256]);
});

test('positionOf throws a RangeError for a vertex that is not a whole number from 0 to vertexCount - 1', () => {
  const m = read();
  for (const v of [-1, 5, 6, 1000, 1.5, 0.5, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
    assert.throws(() => positionOf(m, v), RangeError, `vertex ${v}`);
  }
});

test('positionOf throws a RangeError for every vertex of a mesh with none', () => {
  const m = readMeshes({ version: 1, vertices: 0, indices: 0, materials: [], under: [], parts: {} }, new ArrayBuffer(0));
  assert.throws(() => positionOf(m, 0), RangeError);
});

/* ---------- the error table ---------- */

test('readMeshes: an index that is not an object, or whose version is not 1, throws "version"', () => {
  const g = good();
  const bytes = bytesOf(g);
  for (const bad of [null, undefined, [], [1], 1, 'text', true]) throwsWith('version', () => readMeshes(bad, bytes), `index ${String(bad)}`);
  for (const version of [2, 0, '1', null, 1.5, [1]]) {
    throwsWith('version', () => readMeshes(asJson({ ...indexOf(g), version }), bytes), `version ${JSON.stringify(version)}`);
  }
  const missing = indexOf(g);
  delete missing.version;
  throwsWith('version', () => readMeshes(asJson(missing), bytes), 'no version');
});

test('readMeshes: vertices or indices that are not a whole number of 0 or more throws "length"', () => {
  for (const key of ['vertices', 'indices'] as const) {
    for (const bad of [-1, 1.5, '3', null, Number.NaN, [1]]) {
      throwsWith('length', () => read((index) => { index[key] = bad; }), `${key} ${JSON.stringify(bad)}`);
    }
    throwsWith('length', () => read((index) => { delete index[key]; }), `${key} missing`);
  }
});

test('readMeshes: bytes of any other length than vertices * 12 + indices * 2 throws "length"', () => {
  const g = good();
  const right = bytesOf(g).byteLength;
  for (const size of [0, right - 1, right + 1, right - 2, right + 2, right + 12]) {
    throwsWith('length', () => readMeshes(asJson(indexOf(g)), new ArrayBuffer(size)), `${size} bytes`);
  }
});

test('readMeshes: a count that does not match the bytes throws "length" even when the numbers are whole', () => {
  throwsWith('length', () => read((index) => { index.vertices = 6; }), 'vertices 6');
  throwsWith('length', () => read((index) => { index.indices = 10; }), 'indices 10');
});

test('readMeshes: materials that are not an array of strings throws "materials"', () => {
  for (const bad of [null, 'steel', { 0: 'steel' }, [1, 2], ['steel', 2], ['steel', null]]) {
    throwsWith('materials', () => read((index) => { index.materials = bad; }), `materials ${JSON.stringify(bad)}`);
  }
  throwsWith('materials', () => read((index) => { delete index.materials; }), 'materials missing');
});

test('readMeshes: an under table that is not one pair a material throws "under"', () => {
  const bads: unknown[] = [
    null, 'x', [], [[0, 0]], [[0, 0], [0, 0], [0, 0]],
    [[0, 0], [0]], [[0, 0], [0, 0, 0]], [[0, 0], 'ab'], [[0, 0], null], [[0, 0], ['0', 0]], [[0, 0], [0, '0']],
  ];
  for (const bad of bads) throwsWith('under', () => read((index) => { index.under = bad; }), `under ${JSON.stringify(bad)}`);
});

test('readMeshes: an under pair\'s index that is not a material\'s throws "under"', () => {
  for (const at of [2, 3, 100, -1, 0.5]) {
    throwsWith('under', () => read((index) => { index.under = [[0, 0], [at, 0.5]]; }), `index ${at}`);
  }
});

test('readMeshes: an under pair\'s second number outside 0 to 1 throws "under"', () => {
  for (const wear of [-0.01, 1.01, 2, -1]) {
    throwsWith('under', () => read((index) => { index.under = [[0, 0], [0, wear]]; }), `wear ${wear}`);
  }
});

test('readMeshes: parts that is missing or not an object throws "part"', () => {
  throwsWith('part', () => read((index) => { delete index.parts; }), 'parts missing');
  for (const bad of [null, [], [1], 5, 'zeta', true]) {
    throwsWith('part', () => read((index) => { index.parts = bad; }), `parts ${JSON.stringify(bad)}`);
  }
});

test('readMeshes: a part that is not an object throws "part"', () => {
  for (const bad of [null, [], [1], 5, 'zeta', true]) {
    throwsWith('part', () => read((index) => { index.parts = { p: bad }; }), `part ${JSON.stringify(bad)}`);
  }
});

test('readMeshes: a part with any of its five fields missing throws "part" (a missing map is not null)', () => {
  for (const key of ['first', 'count', 'wrap', 'box', 'map']) {
    throwsWith('part', () => read((index) => {
      const p: Record<string, unknown> = { first: 0, count: 3, wrap: 'flat', box: [1, 1], map: null };
      delete p[key];
      index.parts = { p };
    }), `part without ${key}`);
  }
});

test('readMeshes: a part\'s first or count that is not a whole number of 0 or more throws "part"', () => {
  for (const key of ['first', 'count'] as const) {
    for (const bad of [-3, 1.5, '3', null, Number.NaN]) {
      throwsWith('part', () => read((index) => { index.parts = { p: { first: 0, count: 3, wrap: 'flat', box: [1, 1], map: null, [key]: bad } }; }), `${key} ${JSON.stringify(bad)}`);
    }
  }
});

test('readMeshes: a part\'s count that is not a multiple of 3 throws "part"', () => {
  for (const count of [1, 2, 4, 5, 7, 8]) {
    throwsWith('part', () => read((index) => { index.parts = { p: { first: 0, count, wrap: 'flat', box: [1, 1], map: null } }; }), `count ${count}`);
  }
});

test('readMeshes: a part that reaches past the indices throws "part", and one that ends exactly at the end does not', () => {
  throwsWith('part', () => read((index) => { index.parts = { p: { first: 6, count: 6, wrap: 'flat', box: [1, 1], map: null } }; }), 'first 6 count 6');
  throwsWith('part', () => read((index) => { index.parts = { p: { first: 10, count: 0, wrap: 'flat', box: [1, 1], map: null } }; }), 'first 10 count 0');
  throwsWith('part', () => read((index) => { index.parts = { p: { first: 0, count: 12, wrap: 'flat', box: [1, 1], map: null } }; }), 'first 0 count 12');
  assert.doesNotThrow(() => read((index) => { index.parts = { p: { first: 6, count: 3, wrap: 'flat', box: [1, 1], map: null } }; }));
});

test('readMeshes: a part whose wrap is neither word throws "part"', () => {
  for (const wrap of ['Flat', 'round ', 'spherical', '', null, 1]) {
    throwsWith('part', () => read((index) => { index.parts = { p: { first: 0, count: 3, wrap, box: [1, 1], map: null } }; }), `wrap ${JSON.stringify(wrap)}`);
  }
});

test('readMeshes: a part whose box is not two numbers of 0 or more throws "part"', () => {
  for (const box of [[1], [1, 2, 3], [-1, 2], [1, -2], ['1', 2], [1, null], 'ab', null, 5, [Number.NaN, 1]]) {
    throwsWith('part', () => read((index) => { index.parts = { p: { first: 0, count: 3, wrap: 'flat', box, map: null } }; }), `box ${JSON.stringify(box)}`);
  }
});

test('readMeshes: a part whose map is neither null nor four numbers in 0 to 1 throws "part"', () => {
  for (const map of [[0, 0, 1], [0, 0, 1, 1, 1], [-0.1, 0, 1, 1], [0, 0, 1.1, 1], [0, 0, 1, 2], ['0', 0, 1, 1], [0, null, 1, 1], 'abcd', 0, {}]) {
    throwsWith('part', () => read((index) => { index.parts = { p: { first: 0, count: 3, wrap: 'flat', box: [1, 1], map } }; }), `map ${JSON.stringify(map)}`);
  }
});

test('readMeshes: an index in the bytes that is vertices or more throws "index"', () => {
  for (const bad of [5, 6, 255, 65535]) {
    throwsWith('index', () => read(undefined, (g) => { g.indices = [0, 1, 2, 2, 3, 4, 4, 0, bad]; return bytesOf(g); }), `index ${bad}`);
  }
  assert.doesNotThrow(() => read(undefined, (g) => { g.indices = [0, 1, 2, 2, 3, 4, 4, 0, 4]; return bytesOf(g); }));
});

test('readMeshes: an index is read little-endian (0x0100 is 256, not 1)', () => {
  throwsWith('index', () => read(undefined, (g) => {
    g.indices = [0, 1, 2, 2, 3, 4, 4, 0, 1];
    const bytes = bytesOf(g);
    new DataView(bytes).setUint8(5 * VERTEX_BYTES + 16, 0); new DataView(bytes).setUint8(5 * VERTEX_BYTES + 17, 1);
    return bytes;
  }), 'index 256');
});

test('readMeshes: a vertex whose material is not an index of materials throws "material"', () => {
  for (const bad of [2, 3, 255]) {
    throwsWith('material', () => read(undefined, (g) => { g.vertices[2]!.material = bad; return bytesOf(g); }), `material ${bad}`);
  }
});

test('readMeshes: a vertex no triangle uses is still checked for its material', () => {
  throwsWith('material', () => read((index, g) => { g.indices = [0, 1, 2, 2, 1, 0, 0, 1, 2]; index.indices = 9; }, (g) => { g.vertices[4]!.material = 9; return bytesOf(g); }), 'unused vertex');
});

test('readMeshes: a material count of 1 makes every vertex\'s material 0 or a throw', () => {
  throwsWith('material', () => read((index) => { index.materials = ['only']; index.under = [[0, 0]]; }), 'vertices of material 1');
});

/* ---------- the order of the checks ---------- */

test('the checks run in the order of the table: version, length, materials, under, part, index, material', () => {
  const words = ['version', 'length', 'materials', 'under', 'part', 'index', 'material'];
  /* Row `upTo` and every row after it are broken at once; the earlier rows are good, so the first broken row is the one named. */
  for (const [upTo, word] of words.entries()) {
    const h = good();
    const index = indexOf(h);
    h.vertices[2]!.material = 7;
    if (upTo <= 5) h.indices = [0, 1, 2, 2, 3, 4, 4, 0, 99];
    let bytes = bytesOf(h);
    if (upTo <= 4) index.parts = { p: { first: 0, count: 4, wrap: 'flat', box: [1, 1], map: null } };
    if (upTo <= 3) index.under = [[0, 0]];
    if (upTo <= 2) index.materials = 'steel';
    if (upTo <= 1) bytes = new ArrayBuffer(3);
    if (upTo <= 0) index.version = 2;
    throwsWith(word, () => readMeshes(asJson(index), bytes), `with the rows from "${word}" on all wrong`);
  }
});

test('readMeshes: a wrong length is reported before a wrong materials list, which is reported before a wrong under table', () => {
  throwsWith('length', () => read((index) => { index.materials = 5; index.under = 5; }, () => new ArrayBuffer(1)), 'length first');
  throwsWith('materials', () => read((index) => { index.materials = 5; index.under = 5; }), 'materials before under');
});

test('readMeshes: a bad part is reported before a bad index in the bytes, and a bad index before a bad material', () => {
  throwsWith('part', () => read((index) => { index.parts = { p: { first: 0, count: 2, wrap: 'flat', box: [1, 1], map: null } }; }, (g) => { g.indices = [0, 1, 2, 2, 3, 4, 4, 0, 99]; return bytesOf(g); }), 'part before index');
  throwsWith('index', () => read(undefined, (g) => { g.indices = [0, 1, 2, 2, 3, 4, 4, 0, 99]; g.vertices[2]!.material = 9; return bytesOf(g); }), 'index before material');
});

/* ---------- rigOf ---------- */

type Row = readonly [part: string, piece: string | null, lid?: true];
const table: readonly (readonly [object: ThrownObject, lidOn: boolean, rows: readonly Row[]])[] = [
  ['chair', true, [['chair-back', null], ['chair-seat', 'seat'], ['chair-rear', 'rear']]],
  ['chair', false, [['chair-back', null], ['chair-seat', 'seat'], ['chair-rear', 'rear']]],
  ['ladder', true, [
    ['ladder-front', null], ['ladder-tread', 'tread-0'], ['ladder-tread', 'tread-1'], ['ladder-tread', 'tread-2'], ['ladder-tread', 'tread-3'],
    ['ladder-rear', 'rear'], ['ladder-spreader', 'spreader'],
  ]],
  ['ladder', false, [
    ['ladder-front', null], ['ladder-tread', 'tread-0'], ['ladder-tread', 'tread-1'], ['ladder-tread', 'tread-2'], ['ladder-tread', 'tread-3'],
    ['ladder-rear', 'rear'], ['ladder-spreader', 'spreader'],
  ]],
  ['can', true, [['can-body', null], ['can-lid', null, true]]],
  ['can', false, [['can-body', null]]],
  ['extinguisher', true, [['ext-body', null]]],
  ['extinguisher', false, [['ext-body', null]]],
];

for (const [object, lidOn, rows] of table) {
  test(`rigOf(${object}, lid ${lidOn ? 'on' : 'off'}) is its table row, in order, with the lid flag only on can-lid`, () => {
    const got = rigOf(object, lidOn);
    assert.deepEqual(got.map((r) => ({ ...r })), rows.map(([part, piece, lid]) => ({ part, piece, lid: lid === true })));
  });

  test(`rigOf(${object}, lid ${lidOn ? 'on' : 'off'}) names only pieces of piecesFor at folds 0, 0.5 and 1`, () => {
    const rig = rigOf(object, lidOn);
    for (const fold of [0, 0.5, 1]) {
      const names = new Set(piecesFor(object, fold, lidOn).map((p) => p.name));
      for (const r of rig) if (r.piece !== null) assert.ok(names.has(r.piece), `${r.part} hangs on ${r.piece}, which is not a piece of ${object} at fold ${fold}`);
    }
  });

  test(`rigOf(${object}, lid ${lidOn ? 'on' : 'off'}) is the same array for the same arguments`, () => {
    assert.equal(rigOf(object, lidOn), rigOf(object, lidOn));
  });
}

test('rigOf: lidOn changes nothing for the chair, the ladder and the extinguisher', () => {
  for (const object of ['chair', 'ladder', 'extinguisher'] as const) {
    assert.deepEqual(rigOf(object, true).map((r) => ({ ...r })), rigOf(object, false).map((r) => ({ ...r })));
  }
});

test('rigOf: the lid flag is true for can-lid and for no other part of any object', () => {
  for (const object of ['chair', 'ladder', 'can', 'extinguisher'] as const) {
    for (const lidOn of [true, false]) {
      for (const r of rigOf(object, lidOn)) assert.equal(r.lid, r.part === 'can-lid', `${object} ${r.part}`);
    }
  }
});
