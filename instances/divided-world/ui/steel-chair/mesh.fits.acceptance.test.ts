/**
 * Acceptance (the Steel Chair solids plan, Task 1): the art fits the bodies. Reads the real art, which Task 2 makes, so it fails until then.
 *
 *   node --experimental-strip-types --no-warnings=ExperimentalWarning --test instances/divided-world/ui/steel-chair/mesh.fits.acceptance.test.ts
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { SHAPES, type Vec3 } from './body.ts';
import { piecesFor, protrusionOf } from './chair.ts';
import { positionOf, readMeshes, rigOf, type Meshes } from './mesh.ts';
import type { ThrownObject } from './objects.ts';

const OBJECTS: readonly ThrownObject[] = ['chair', 'can', 'ladder', 'extinguisher'];

const here = (name: string): string => fileURLToPath(new URL(`./art/${name}`, import.meta.url));
function load(): Meshes {
  const json = JSON.parse(fs.readFileSync(here('meshes.json'), 'utf8')) as unknown;
  const bin = fs.readFileSync(here('meshes.bin'));
  return readMeshes(json, bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength) as ArrayBuffer);
}

test('every part rigOf names for any object, lid on or off, is in the art', () => {
  const meshes = load();
  for (const object of OBJECTS) {
    for (const lidOn of [true, false]) {
      for (const r of rigOf(object, lidOn)) assert.ok(meshes.parts.has(r.part), `${object}: no part ${r.part} in the art`);
    }
  }
});

for (const object of OBJECTS) {
  test(`${object}: every vertex of every part lies no farther out than the pieces already do (protrusionOf + 0.01)`, () => {
    const meshes = load();
    const shape = SHAPES[object];
    const allowed = protrusionOf(object) + 0.01;
    const pieces = piecesFor(object, 0, false);
    const dirs: Vec3[] = [[1, 0, 0], [0, 1, 0], [0, 0, 1], ...shape.faces];
    let checked = 0;
    for (const r of rigOf(object, false)) {
      const part = meshes.parts.get(r.part);
      assert.ok(part, `no part ${r.part}`);
      let m: readonly number[] | null = null;
      if (r.piece !== null) {
        const piece = pieces.find((p) => p.name === r.piece);
        assert.ok(piece, `${object} has no piece ${r.piece} at fold 0`);
        m = piece.matrix;
      }
      const used = new Set<number>();
      for (let i = part.first; i < part.first + part.count; i++) used.add(meshes.indices[i]!);
      for (const v of used) {
        const q = positionOf(meshes, v);
        const p: Vec3 = m === null ? q : [
          m[0]! * q[0] + m[4]! * q[1] + m[8]! * q[2] + m[12]!,
          m[1]! * q[0] + m[5]! * q[1] + m[9]! * q[2] + m[13]!,
          m[2]! * q[0] + m[6]! * q[1] + m[10]! * q[2] + m[14]!,
        ];
        const len = Math.hypot(...p);
        const here: Vec3[] = len > 0 ? [...dirs, [p[0] / len, p[1] / len, p[2] / len]] : dirs;
        for (const d of here) {
          for (const sign of [1, -1]) {
            const n: Vec3 = [sign * d[0], sign * d[1], sign * d[2]];
            const out = n[0] * p[0] + n[1] * p[1] + n[2] * p[2] - shape.support(n);
            assert.ok(out <= allowed, `${object} ${r.part} vertex ${v} at (${p.map((x) => x.toFixed(2)).join(', ')}) is ${out.toFixed(3)} px out along (${n.map((x) => x.toFixed(2)).join(', ')}), allowed ${allowed.toFixed(3)}`);
          }
        }
        checked++;
      }
    }
    assert.ok(checked > 0, `${object} has no vertices to check`);
  });
}
