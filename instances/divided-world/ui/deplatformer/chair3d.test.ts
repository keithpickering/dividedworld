/** Deplatformer's chair, the builder's tests (docs/plans/2027-01-01-deplatformer-plan.md, Task 7). */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Mesh, Object3D } from 'three';

import { rigOf, UNIT, VERTEX_BYTES } from '../steel-chair/mesh.ts';
import { chair3d, type ChairArt } from './chair3d.ts';

test('each part of the chair is drawn with its own triangles, and no other part\'s', () => {
  const names = [...new Set(rigOf('chair', false).map((r) => r.part))];
  const indices = Uint16Array.from({ length: names.length * 3 }, (_, i) => i);
  const parts = new Map(names.map((name, i) => [name, { first: i * 3, count: 3 }]));
  const meshes = { vertices: new ArrayBuffer(indices.length * VERTEX_BYTES), vertexCount: indices.length, indices, parts, materials: ['steel'] };
  const made = chair3d({ meshes, caps: {} } as unknown as ChairArt);
  const drawn: number[][] = [];
  made.object.traverse((o: Object3D) => { if ((o as Mesh).isMesh) drawn.push([...(o as Mesh).geometry.index!.array]); });
  assert.deepEqual(drawn, rigOf('chair', false).map((r) => { const first = names.indexOf(r.part) * 3; return [first, first + 1, first + 2]; }));
  assert.ok(names.length > 1);
});

test('a corner of the chair is where its mesh has it', () => {
  const names = [...new Set(rigOf('chair', false).map((r) => r.part))];
  const vertices = new ArrayBuffer(3 * VERTEX_BYTES), view = new DataView(vertices);
  [[300, -2, 5], [-700, 40, 9000], [0, 1, 256]].forEach((at, i) => at.forEach((v, k) => view.setInt16(i * VERTEX_BYTES + k * 2, v, true)));
  const meshes = { vertices, vertexCount: 3, indices: Uint16Array.of(0, 1, 2), parts: new Map(names.map((name) => [name, { first: 0, count: 3 }])), materials: ['steel'] };
  const made = chair3d({ meshes, caps: {} } as unknown as ChairArt);
  const first: Mesh[] = [];
  made.object.traverse((o: Object3D) => { if ((o as Mesh).isMesh) first.push(o as Mesh); });
  assert.deepEqual([...first[0]!.geometry.getAttribute('position').array], [300, -2, 5, -700, 40, 9000, 0, 1, 256].map((v) => v / UNIT));
});
