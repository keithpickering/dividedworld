/** Where a piece of the post lies on a platform, the builder's tests (docs/plans/2027-01-01-deplatformer-plan.md, Task 7). */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { BoxGeometry, type BufferAttribute, type BufferGeometry, Vector3 } from 'three';

import { blocks, faceFit, joined, prism, sliceFit } from './meshes.ts';

const piece = (h: number, w = 190) => ({ x: 20, y: 30, w, h, said: 'words' });
const near = (got: number, want: number) => assert.ok(Math.abs(got - want) < 1e-9, `${got} is not ${want}`);

test('a piece cut short where the row ends is taken at its own height, and not stretched', () => {
  const fit = faceFit(piece(40), 3.4, 2.7, 'top')!;
  assert.deepEqual(fit.region, { x: 20, y: 30, w: 190, h: 40 });
  near(fit.w, 3.4);
  near(fit.h, (3.4 / 190) * 40);
});

test('a face keeps the shape of the part of the piece it shows', () => {
  for (const [w, h, how] of [[3.4, 2.7, 'top'], [4.6, 1.9, 'top'], [5.2, 1.33, 'top'], [3.4, 0.7, 'flat']] as const) {
    const fit = faceFit(piece(144), w, h, how)!;
    near(fit.w / fit.h, fit.region.w / fit.region.h);
    assert.ok(fit.w <= w + 1e-9 && fit.h <= h + 1e-9);
    assert.ok(fit.region.h <= 144 + 1e-9);
  }
});

test('a piece with no layout leaves the platform plain', () => {
  assert.equal(faceFit(piece(0, 0), 3, 2, 'top'), null);
  assert.equal(faceFit(undefined, 3, 2, 'top'), null);
});

test('a bridge is cut over its blocks, and a block past the words has none', () => {
  const fit = faceFit(piece(144), 5.4, 2.3, 'top')!;
  const middle = sliceFit(fit, -0.54, 0.54)!;
  near(middle.region.w, (1.08 / fit.w) * 190);
  near(middle.region.x + middle.region.w / 2, 20 + 95);
  assert.equal(sliceFit(fit, fit.w / 2 + 0.1, fit.w / 2 + 1), null);
});

const vertex = (g: BufferGeometry, i: number) => new Vector3().fromBufferAttribute(g.getAttribute('position') as BufferAttribute, i);

test('shapes joined keep their own corners, each part drawn from its own alone', () => {
  const g = joined([new BoxGeometry(1, 1, 1), new BoxGeometry(1, 1, 1).translate(10, 0, 0)], (part) => part);
  for (const q of g.groups) {
    for (let i = q.start; i < q.start + q.count; i++) assert.equal(Math.round(vertex(g, g.index!.getX(i)).x / 10) + 0, q.materialIndex);
  }
  assert.equal(g.index!.count, 72);
});

test('a bridge\'s blocks each end their own run of corners', () => {
  const box = () => new BoxGeometry(1, 1, 1);
  const { upTo } = blocks([0, 0, 1].map((block) => ({ g: box(), block, of: () => 0 })));
  assert.deepEqual(upTo, [48, 72]);
});

test('a turner of n sides is closed: its ends at half its length each way, every corner at the edge, the sides one paint and the ends another', () => {
  for (const n of [4, 6]) {
    const apothem = 1.15, length = 3, side = 2 * apothem * Math.tan(Math.PI / n), c = apothem / Math.cos(Math.PI / n);
    const g = prism(n, apothem, length, side);
    const corners = [new Set<string>(), new Set<string>()];
    const ends = new Set<number>();
    for (const q of g.groups) {
      for (let i = q.start; i < q.start + q.count; i++) {
        const v = vertex(g, g.index!.getX(i));
        assert.ok(Math.abs(Math.abs(v.x) - length / 2) < 1e-6, `x ${v.x}`);
        assert.ok(Math.abs(Math.hypot(v.y, v.z) - c) < 1e-6, `${Math.hypot(v.y, v.z)} is not ${c}`);
        corners[q.materialIndex!]!.add(`${(v.y + 9).toFixed(4)} ${(v.z + 9).toFixed(4)}`);
        if (q.materialIndex === 1) ends.add(Math.sign(v.x));
      }
    }
    assert.equal(corners[0]!.size, n);
    assert.deepEqual([...corners[1]!].sort(), [...corners[0]!].sort());
    assert.equal(ends.size, 2);
    /* A side's triangles run the length of it; an end's lie across it. */
    for (const q of g.groups) {
      const xs = [0, 1, 2].map((k) => vertex(g, g.index!.getX(q.start + k)).x);
      assert.equal(new Set(xs.map(Math.sign)).size, q.materialIndex === 0 ? 2 : 1);
    }
  }
});
