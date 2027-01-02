/** Deplatformer's bridge as drawn, the builder's tests (docs/plans/2027-01-01-deplatformer-plan.md, Task 7). */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Mesh, MeshLambertMaterial, Object3D } from 'three';

import { platforms } from './platforms.ts';
import { skinOf } from './skin.ts';
import { tower as towerOf, type Tower } from './tower.ts';

const picture = { canvas: { getContext: () => null } as unknown as HTMLCanvasElement, w: 760, h: 600, scale: 1 };
const pieces = [{ x: 10, y: 0, w: 380, h: 140, said: 'words' }];

function bridge() {
  const base = towerOf(3, 12);
  const first = base.platforms[0]!;
  const blocks = Array.from({ length: 5 }, () => ({ load: 0, drop: 0, speed: 0, gone: 0 }));
  const tower: Tower = { ...base, platforms: [{ ...first, kind: 'bridge', w: 5.4, d: 2.3, h: 0.7, blocks }] };
  const made = platforms(tower, picture, pieces, skinOf(() => ''), 1);
  const meshes: Mesh[] = [];
  made.group.traverse((o: Object3D) => { if ((o as Mesh).isMesh) meshes.push(o as Mesh); });
  return { made, meshes, blocks };
}

/** The highest point of each fifth of the bridge, along its width. */
function tops(mesh: Mesh): number[] {
  const at = mesh.geometry.getAttribute('position');
  const high = [-1e9, -1e9, -1e9, -1e9, -1e9];
  for (let i = 0; i < at.count; i++) {
    const j = Math.max(0, Math.min(4, Math.floor((at.getX(i) / 5.4 + 0.5) * 5)));
    high[j] = Math.max(high[j]!, at.getY(i));
  }
  return high;
}

test('a bridge is one geometry, drawn in no more calls than it has paints', () => {
  const { meshes } = bridge();
  assert.equal(meshes.length, 1);
  assert.ok(meshes[0]!.geometry.groups.length <= 4, `${meshes[0]!.geometry.groups.length} draw calls`);
});

test('each block is still drawn at its own drop, trembles when stood on, and is gone once far down', () => {
  const { made, meshes, blocks } = bridge();
  made.update(0);
  const before = tops(meshes[0]!);
  blocks[1]!.drop = 2;
  blocks[2]!.load = 1;
  blocks[3]!.drop = 30;
  made.update(0.5);
  const after = tops(meshes[0]!);
  assert.ok(Math.abs(after[0]! - before[0]!) < 1e-6);
  assert.ok(Math.abs(after[1]! - (before[1]! - 2)) < 1e-6);
  const shake = after[2]! - before[2]!;
  assert.ok(shake !== 0 && Math.abs(shake) <= 0.046, `${shake}`);
  assert.ok(after[3]! < -100);
});

test('a belt\'s words go the way it carries whoever stands on it', () => {
  for (const dir of [1, -1] as const) {
    const base = towerOf(3, 12);
    const tower: Tower = { ...base, platforms: [{ ...base.platforms[0]!, kind: 'belt', dir, w: 4, d: 2.7, h: 0.7 }] };
    const made = platforms(tower, picture, pieces, skinOf(() => ''), 1);
    const words: Mesh[] = [];
    made.group.traverse((o: Object3D) => { if ((o as Mesh).geometry?.type === 'PlaneGeometry') words.push(o as Mesh); });
    /* What of the picture is at the belt's left end: content that moves along +x is read from further back. */
    const atLeft = (t: number) => {
      made.update(t);
      return words[0]!.geometry.getAttribute('uv').getX(0);
    };
    const moved = atLeft(0.2) - atLeft(0.1);
    assert.ok(Math.sign(moved) === -dir, `dir ${dir}: ${moved}`);
  }
});

test('the strips beside the words are the color most of the piece is, with a letter under its corner, and each piece is read once', () => {
  const INK = [16, 16, 96], PAPER = [255, 244, 224];
  let reads = 0, sampled = 0;
  /* Paper, but for a rule down its left edge, a letter over its corner and a line of them through its middle. */
  const ink = (x: number, y: number) => x < 6 || (x < 40 && y < 20) || (y > 60 && y < 80 && x % 30 < 10);
  const getImageData = (x0: number, y0: number, w: number, h: number) => {
    reads++;
    sampled += w * h;
    const data: number[] = [];
    for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) data.push(...(ink(x - 10, y) ? INK : PAPER), 255);
    return { data };
  };
  const inked = { ...picture, canvas: { getContext: () => ({ getImageData }) } as unknown as HTMLCanvasElement };
  const base = towerOf(3, 12);
  const slab = { ...base.platforms[0]!, kind: 'slab' as const, w: 4, d: 2.7, h: 0.7 };
  const made = platforms({ ...base, platforms: [slab, slab, slab, slab] }, inked, pieces, skinOf(() => ''), 1);
  const colors = new Set<string>();
  made.group.traverse((o: Object3D) => {
    const m = (o as Mesh).material as MeshLambertMaterial | MeshLambertMaterial[] | undefined;
    for (const one of m === undefined ? [] : [m].flat()) colors.add(one.color.getHexString());
  });
  assert.ok(colors.has('fff4e0'), [...colors].join(' '));
  assert.ok(!colors.has('101060'));
  assert.ok(reads <= 8 && sampled <= 8 * 380, `${reads} reads of ${sampled} pixels`);
});
