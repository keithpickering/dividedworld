/**
 * Acceptance, Task 1: the bake's codecs, the record's sources, and the guard (docs/plans/2026-12-11-haze-vp9-plan.md).
 * Written from the spec alone. The modules are imported as namespaces so the file loads before the code exists and each case fails on its own.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import * as hm from './haze-motion.mjs';
import * as chk from './check-haze-motion.mjs';
import { ENGINE_SOURCES, alphaCap, layersOf, sha256, sourceSlices } from './haze-assets.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const read = (f: string) => fs.readFileSync(root + f, 'utf8');
const DRAW = 'engine/ui/glass/motion-gl.ts';
const GLASS = JSON.parse(read('instances/divided-world/ui/glass.json'));
const UI = 'instances/x/ui';
const SIZE: Record<string, { width: number; height: number }> = { wide: { width: 1440, height: 1586 }, narrow: { width: 442, height: 1184 } };
const CODEC: Record<string, Record<string, string>> = {
  wide: { av1: 'av01.0.08M.08', vp9: 'vp09.00.50.08' },
  narrow: { av1: 'av01.0.04M.08', vp9: 'vp09.00.30.08' },
};

/** A valid instance in the spec's record shape, built fresh each time (so a poison never leaks into the next case). */
function scenario(): { ui: any; texts: Record<string, string> } {
  const texts: Record<string, string> = {};
  for (const f of [...ENGINE_SOURCES, DRAW]) texts[f] = read(f);
  const glass = structuredClone(GLASS);
  const shaderSha256 = sha256(Buffer.from(sourceSlices(glass, texts)['engine/ui/glass/haze.ts']));
  const record: any = {};
  const files: Record<string, Buffer> = {};
  for (const kind of ['wide', 'narrow']) {
    const layers = layersOf(glass, kind);
    const { width, height } = SIZE[kind];
    const sources = ['av1', 'vp9'].map((name, n) => {
      const file = `${kind}.${name}.webm`;
      const bytes = Buffer.alloc(3000 + 1000 * n, name === 'av1' ? 7 : 9);
      files[file] = bytes;
      return {
        name,
        codec: CODEC[kind][name],
        file,
        bytes: bytes.length,
        sha256: sha256(bytes),
        layers: layers.map((_: any, i: number) => ({ layer: i, peak: alphaCap(layers[i].max) + 5, frame0MaxDiff: 3, frame0P999Diff: 2, frame0MeanDiff: 0.3 })),
      };
    });
    record[kind] = {
      seconds: 24,
      fps: 24,
      frames: 576,
      css: { width: 590, height: 900 },
      width,
      height,
      view: { width, height: 676 },
      layersSha256: hm.layersHash(layers),
      shaderSha256,
      layers: layers.map((l: any, i: number) => ({ layer: i, lit: l.lit, rect: { x: 0, y: 0, width, height: 100 }, view: { y: 0, height: 100 }, cap: alphaCap(l.max), drawnPeak: alphaCap(l.max) })),
      sources,
    };
  }
  return { ui: { path: UI, glass, record, files }, texts };
}

const faultsOf = (s: { ui: any; texts: Record<string, string> }): string[] => chk.motionFaults(s);
const has = (faults: string[], ...words: string[]) => faults.some((f) => words.every((w) => f.includes(w)));

/** The valid instance is clean, then one poison is applied and some line holds `words`. */
function poisoned(name: string, poison: (s: { ui: any; texts: Record<string, string> }) => void, ...words: string[]) {
  test(name, () => {
    const s = scenario();
    assert.deepEqual(faultsOf(s), [], 'the unpoisoned instance is clean');
    poison(s);
    const faults = faultsOf(s);
    assert.ok(has(faults, ...words), `no line holds ${JSON.stringify(words)}: ${JSON.stringify(faults)}`);
  });
}
const src = (s: any, kind: string, name: string) => s.ui.record[kind].sources.find((x: any) => x.name === name);

test('a valid instance in the new record shape has no fault', () => {
  assert.deepEqual(faultsOf(scenario()), []);
});

test('av1CodecFor gives the lowest seq_level_idx that holds the picture', () => {
  assert.equal(hm.av1CodecFor(1440, 1586), 'av01.0.08M.08');
  assert.equal(hm.av1CodecFor(442, 1184), 'av01.0.04M.08');
  assert.equal(hm.av1CodecFor(10000, 10000), 'av01.0.16M.08');
});

test('vp9CodecFor gives the lowest level whose picture, sample rate and dimension hold the loop', () => {
  assert.equal(hm.vp9CodecFor(1440, 1586, 24), 'vp09.00.50.08');
  assert.equal(hm.vp9CodecFor(442, 1184, 24), 'vp09.00.30.08');
  assert.equal(hm.vp9CodecFor(400, 300, 24), 'vp09.00.20.08');
  assert.equal(hm.vp9CodecFor(600, 400, 60), 'vp09.00.30.08');
  assert.equal(hm.vp9CodecFor(1000, 100, 24), 'vp09.00.21.08');
  assert.equal(hm.vp9CodecFor(1920, 1080, 60), 'vp09.00.41.08');
  assert.equal(hm.vp9CodecFor(20000, 20000, 1000), 'vp09.00.62.08');
});

test('codecString picks the family by name and throws for any other', () => {
  assert.equal(hm.codecString('av1', 1440, 1586, 24), 'av01.0.08M.08');
  assert.equal(hm.codecString('vp9', 442, 1184, 24), 'vp09.00.30.08');
  assert.throws(() => hm.codecString('h264', 1, 1, 1));
});

test('CODECS is av1 then vp9, and av1 uses av1Args', () => {
  assert.equal(hm.CODECS.length, 2);
  assert.deepEqual(hm.CODECS.map((c: any) => [c.name, c.ext]), [['av1', 'av1'], ['vp9', 'vp9']]);
  assert.equal(hm.CODECS[0].args, hm.av1Args);
});

test('vp9Args is exactly the spec\'s list', () => {
  const expect = (frames: number) => ['-c:v', 'libvpx-vp9', '-crf', '40', '-b:v', '0', '-deadline', 'good', '-cpu-used', '1', '-row-mt', '1', '-pix_fmt', 'yuv420p', '-g', String(frames), '-an'];
  assert.deepEqual(hm.vp9Args(576), expect(576));
  assert.deepEqual(hm.CODECS[1].args(48), expect(48));
});

poisoned('a loop\'s sources is [] is a fault naming the kind and sources', (s) => { s.ui.record.wide.sources = []; }, 'wide', 'sources');
poisoned('a loop with no sources key is a fault naming the kind and sources', (s) => { delete s.ui.record.narrow.sources; }, 'narrow', 'sources');
poisoned('sources vp9 then av1 is a fault naming the kind and order', (s) => { s.ui.record.wide.sources.reverse(); }, 'wide', 'order');
poisoned('sources av1 alone is a fault naming the kind and sources', (s) => { s.ui.record.narrow.sources = [src(s, 'narrow', 'av1')]; }, 'narrow', 'sources');
poisoned('two av1 sources and a vp9 source is a fault naming the kind and sources', (s) => {
  const av1 = src(s, 'wide', 'av1');
  s.ui.record.wide.sources = [av1, structuredClone(av1), src(s, 'wide', 'vp9')];
}, 'wide', 'sources');
poisoned('a wrong codec string is a fault naming the file and codec', (s) => { src(s, 'wide', 'vp9').codec = 'vp09.00.40.08'; }, 'wide.vp9.webm', 'codec');
poisoned('a source file not in the folder is a fault naming the file and missing', (s) => { delete s.ui.files['wide.vp9.webm']; }, 'wide.vp9.webm', 'missing');
poisoned('a recorded bytes one more than the file is a fault naming the file and bytes', (s) => { src(s, 'wide', 'vp9').bytes += 1; }, 'wide.vp9.webm', 'bytes');
poisoned('a file with one byte changed is a fault naming the file and sha256', (s) => {
  const b = Buffer.from(s.ui.files['wide.vp9.webm']);
  b[0] = b[0] ^ 1;
  s.ui.files['wide.vp9.webm'] = b;
}, 'wide.vp9.webm', 'sha256');
poisoned('a file of 1,000,001 bytes, recorded rightly, is a fault naming the file and budget', (s) => {
  const b = Buffer.alloc(1_000_001, 5);
  s.ui.files['wide.vp9.webm'] = b;
  const r = src(s, 'wide', 'vp9');
  r.bytes = b.length;
  r.sha256 = sha256(b);
}, 'wide.vp9.webm', 'budget');
poisoned('a vp9 layer frame0P999Diff of 7 is a fault naming the file and the 99.9th percentile', (s) => { src(s, 'narrow', 'vp9').layers[0].frame0P999Diff = 7; }, 'narrow.vp9.webm', '99.9th percentile');
poisoned('a vp9 layer frame0MeanDiff of 1.5 is a fault naming the file and on average', (s) => { src(s, 'narrow', 'vp9').layers[0].frame0MeanDiff = 1.5; }, 'narrow.vp9.webm', 'on average');
poisoned('a vp9 source with one layer fewer than the field is a fault naming the file and layer', (s) => { src(s, 'narrow', 'vp9').layers.pop(); }, 'narrow.vp9.webm', 'layer');
poisoned('an extra file no source names is a fault naming the file and no source', (s) => { s.ui.files['old.av1.webm'] = Buffer.alloc(100, 1); }, 'old.av1.webm', 'no source');
poisoned('a drawnPeak of its cap plus one is a fault naming the kind and cap', (s) => { s.ui.record.wide.layers[0].drawnPeak = s.ui.record.wide.layers[0].cap + 1; }, 'wide', 'cap');
