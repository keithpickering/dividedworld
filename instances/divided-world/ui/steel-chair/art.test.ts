/**
 * Steel Chair's solids' art (docs/plans/2026-12-13-steel-chair-solids-plan.md, Task 2; the scripts are
 * docs/research/2026-12-13-steel-chair-renders/models.py and wear.py): the files exist, `readMeshes` takes the index and the bytes, every part
 * the rig names is there and holds to the triangle budget, the folder is at most 700 KB, each object's wear picture is as large as its parts'
 * maps say at 6 px a unit, and the balls are 128 px tall and 128 px a material wide. The WebP sizes are read from the files' headers alone.
 * `artFaults` is pure over a way to read a file, so the last test drives it red with a missing file, a wrong ball strip, a wear picture of
 * the wrong size and a folder that is too big.
 *
 *   node --experimental-strip-types --no-warnings=ExperimentalWarning --test instances/divided-world/ui/steel-chair/art.test.ts
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { readMeshes, rigOf, type Meshes } from './mesh.ts';
import type { ThrownObject } from './objects.ts';

const OBJECTS: readonly ThrownObject[] = ['chair', 'can', 'ladder', 'extinguisher'];
const FILES = ['meshes.bin', 'meshes.json', 'matcaps.webp', 'wear-chair.webp', 'wear-can.webp', 'wear-ladder.webp', 'wear-extinguisher.webp', 'licenses.json'];
const BUDGET = 700 * 1024;
const TRIANGLES = 16000;
/** Px a unit in the wear pictures. */
const PX = 6;
const BALL = 128;

interface Size { width: number; height: number }

/** The size a WebP's header gives (a lossy, lossless or extended file), or a sentence saying why not. */
export function webpSize(bytes: Uint8Array): Size | string {
  const tag = (at: number): string => String.fromCharCode(...bytes.subarray(at, at + 4));
  if (bytes.length < 30 || tag(0) !== 'RIFF' || tag(8) !== 'WEBP') return 'is not a WebP image';
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const kind = tag(12);
  if (kind === 'VP8 ') return { width: view.getUint16(26, true) & 0x3fff, height: view.getUint16(28, true) & 0x3fff };
  if (kind === 'VP8L') {
    const v = view.getUint32(21, true);
    return { width: (v & 0x3fff) + 1, height: ((v >>> 14) & 0x3fff) + 1 };
  }
  if (kind === 'VP8X') return { width: (bytes[24]! | (bytes[25]! << 8) | (bytes[26]! << 16)) + 1, height: (bytes[27]! | (bytes[28]! << 8) | (bytes[29]! << 16)) + 1 };
  return 'is not a WebP image this test can read';
}

/** Every fault of the art, as lines naming the file and the predicate; [] when all is well. `read` gives a file's bytes or null. */
export function artFaults(read: (file: string) => Uint8Array | null, triangleBudget = TRIANGLES): string[] {
  const out: string[] = [];
  const bytes = new Map<string, Uint8Array>();
  let total = 0;
  for (const file of FILES) {
    const b = read(file);
    if (b === null) { out.push(`${file}: is missing`); continue; }
    bytes.set(file, b);
    total += b.length;
  }
  if (total > BUDGET) out.push(`the folder is ${total} bytes, over ${BUDGET}`);

  const bin = bytes.get('meshes.bin');
  const json = bytes.get('meshes.json');
  let meshes: Meshes | null = null;
  if (bin && json) {
    try {
      meshes = readMeshes(JSON.parse(new TextDecoder().decode(json)) as unknown, bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength) as ArrayBuffer);
    } catch (e) {
      out.push(`meshes: ${(e as Error).message}`);
    }
  }
  if (meshes) {
    let triangles = 0;
    for (const p of meshes.parts.values()) triangles += p.count / 3;
    if (triangles > triangleBudget) out.push(`the parts hold ${triangles} triangles, over ${triangleBudget}`);
    for (const object of OBJECTS) {
      const maps: { name: string; map: readonly number[]; box: readonly number[]; wrap: string }[] = [];
      for (const lidOn of [true, false]) {
        for (const r of rigOf(object, lidOn)) {
          const p = meshes.parts.get(r.part);
          if (!p) { out.push(`${object}: the rig names ${r.part}, which the art has not`); continue; }
          if (p.map && !maps.some((m) => m.name === p.name)) maps.push({ name: p.name, map: p.map, box: p.box, wrap: p.wrap });
        }
      }
      const file = `wear-${object}.webp`;
      const b = bytes.get(file);
      if (!b) continue;
      const size = webpSize(b);
      if (typeof size === 'string') { out.push(`${file}: ${size}`); continue; }
      let right = 0, bottom = 0;
      for (const m of maps) {
        const [l, t, w, h] = m.map as [number, number, number, number];
        right = Math.max(right, l + w); bottom = Math.max(bottom, t + h);
        const tall = h * size.height;
        if (Math.abs(tall - m.box[1]! * PX) > 1) out.push(`${file}: ${m.name}'s picture is ${tall.toFixed(1)} px tall, its box says ${m.box[1]} units, ${m.box[1]! * PX} px`);
        const wide = w * size.width;
        if (m.wrap === 'flat' && Math.abs(wide - m.box[0]! * PX) > 1) out.push(`${file}: ${m.name}'s picture is ${wide.toFixed(1)} px wide, its box says ${m.box[0]} units, ${m.box[0]! * PX} px`);
        // A round part's box width is 0 in the index (the picture's width is its radius times 2 pi, which the index does not carry), so the
        // width of a round picture is free here: only that it is not thinner than one unit's px is checked. wear.py's `OBJECTS` sets it.
        if (m.wrap === 'round' && wide < PX) out.push(`${file}: ${m.name}'s round picture is ${wide.toFixed(1)} px wide`);
      }
      if (maps.length === 0) out.push(`${file}: no part of ${object} has a map`);
      // the file is exactly as large as its maps reach: what they leave unused across or down is within a px
      const unusedAcross = size.width * (1 - right), unusedDown = size.height * (1 - bottom);
      if (Math.abs(unusedAcross) > 1) out.push(`${file}: its maps leave ${unusedAcross.toFixed(1)} px of the file's ${size.width} px across unused (negative: they reach past it)`);
      if (Math.abs(unusedDown) > 1) out.push(`${file}: its maps leave ${unusedDown.toFixed(1)} px of the file's ${size.height} px down unused (negative: they reach past it)`);
    }
    const balls = bytes.get('matcaps.webp');
    if (balls) {
      const size = webpSize(balls);
      if (typeof size === 'string') out.push(`matcaps.webp: ${size}`);
      else {
        if (size.height !== BALL) out.push(`matcaps.webp: is ${size.height} px tall, not ${BALL}`);
        if (size.width !== BALL * meshes.materials.length) out.push(`matcaps.webp: is ${size.width} px wide, not ${BALL * meshes.materials.length} (${meshes.materials.length} materials)`);
      }
    }
  }
  return out;
}

const dir = fileURLToPath(new URL('./art/', import.meta.url));
const readReal = (file: string): Uint8Array | null => {
  try { return fs.readFileSync(dir + file); } catch (e) { if ((e as NodeJS.ErrnoException).code === 'ENOENT') return null; throw e; }
};

test('the art is all there, reads, fits its budgets and its pictures are the sizes the meshes say', () => {
  assert.deepEqual(artFaults(readReal), []);
});

test('the art folder holds the eight files and no more', () => {
  assert.deepEqual(fs.readdirSync(dir).sort(), [...FILES].sort());
});

test('licenses.json declares every file, CC0, by Divided World', () => {
  const rows = JSON.parse(fs.readFileSync(dir + 'licenses.json', 'utf8')) as { files: string[]; maker: string; terms: { name: string } }[];
  const declared = rows.flatMap((r) => r.files).sort();
  assert.deepEqual(declared, FILES.filter((f) => f !== 'licenses.json').sort());
  for (const r of rows) {
    assert.equal(r.maker, 'Divided World');
    assert.equal(r.terms.name, 'CC0 1.0');
  }
});

test('webpSize reads a lossy, a lossless and an extended header, and refuses what is not a WebP', () => {
  const header = (kind: string, size = 30): Uint8Array => {
    const b = new Uint8Array(size);
    b.set([...'RIFF'].map((c) => c.charCodeAt(0)), 0);
    b.set([...'WEBP'].map((c) => c.charCodeAt(0)), 8);
    b.set([...kind].map((c) => c.charCodeAt(0)), 12);
    return b;
  };
  const lossy = header('VP8 ');
  new DataView(lossy.buffer).setUint16(26, 300 | (2 << 14), true); // the top two bits are a scale, not size
  new DataView(lossy.buffer).setUint16(28, 77 | (1 << 14), true);
  assert.deepEqual(webpSize(lossy), { width: 300, height: 77 });
  const lossless = header('VP8L');
  new DataView(lossless.buffer).setUint32(21, 639 | (127 << 14), true);
  assert.deepEqual(webpSize(lossless), { width: 640, height: 128 });
  const extended = header('VP8X');
  extended.set([0x2b, 0x01, 0x02], 24); // 0x02012b = 131371, plus one
  extended.set([0x4d, 0x00, 0x01], 27); // 0x01004d = 65613, plus one
  assert.deepEqual(webpSize(extended), { width: 131372, height: 65614 });
  assert.equal(webpSize(header('VP8X', 29)), 'is not a WebP image');
  assert.equal(webpSize(header('VP9 ')), 'is not a WebP image this test can read');
});

test('artFaults finds a missing file, a wrong ball strip, a wear picture of the wrong size and a folder that is too big', () => {
  const fake = (w: number, h: number): Uint8Array => {
    const b = new Uint8Array(30);
    b.set([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50, 0x56, 0x50, 0x38, 0x4c, 0, 0, 0, 0, 0x2f]);
    new DataView(b.buffer).setUint32(21, (w - 1) | ((h - 1) << 14), true);
    return b;
  };
  const good = readReal;
  const text = (f: (j: { parts: Record<string, { map: number[] | null }> }) => void): Uint8Array => {
    const j = JSON.parse(new TextDecoder().decode(good('meshes.json')!)) as { parts: Record<string, { map: number[] | null }> };
    f(j);
    return new TextEncoder().encode(JSON.stringify(j));
  };
  const swap = (file: string, bytes: Uint8Array | null) => (f: string): Uint8Array | null => (f === file ? bytes : good(f));
  const chairSize = webpSize(good('wear-chair.webp')!) as Size;
  assert.deepEqual(artFaults(good), []);
  assert.deepEqual(artFaults(swap('meshes.bin', null)).filter((l) => l.startsWith('meshes.bin')), ['meshes.bin: is missing']);
  assert.ok(artFaults(swap('matcaps.webp', fake(127, 128))).includes(`matcaps.webp: is 127 px wide, not ${BALL * 14} (14 materials)`));
  assert.ok(artFaults(swap('matcaps.webp', fake(128 * 14, 100))).includes(`matcaps.webp: is 100 px tall, not ${BALL}`));
  assert.ok(artFaults(swap('licenses.json', new Uint8Array(BUDGET + 1))).some((l) => /^the folder is \d+ bytes, over 716800$/.test(l)));
  // a wear picture whose height is wrong: the parts' maps say it is a different px tall than their boxes
  assert.ok(artFaults(swap('wear-chair.webp', fake(chairSize.width, chairSize.height + 20))).some((l) => l.startsWith('wear-chair.webp') && l.includes('px tall, its box says')));
  assert.ok(artFaults(swap('wear-chair.webp', fake(chairSize.width + 20, chairSize.height))).some((l) => l.includes('px wide, its box says')));
  // the maps reach less than the file: the rightmost chair map (rear) and the tallest (back) are cut short
  assert.ok(artFaults(swap('meshes.json', text((j) => { j.parts['chair-rear']!.map![2] = 0.2; }))).some((l) => l.includes("px of the file's") && l.includes('across unused')));
  assert.ok(artFaults(swap('meshes.json', text((j) => { j.parts['chair-back']!.map![3] = 0.9; }))).some((l) => l.includes("px of the file's") && l.includes('down unused')));
  assert.ok(artFaults(swap('wear-chair.webp', new Uint8Array(40))).includes('wear-chair.webp: is not a WebP image'));
  // the triangle budget
  assert.ok(artFaults(good, 100).some((l) => /^the parts hold \d+ triangles, over 100$/.test(l)));
  // a rig naming a part the meshes lack
  assert.ok(artFaults(swap('meshes.json', text((j) => { j.parts['chair-seatX'] = j.parts['chair-seat']!; delete j.parts['chair-seat']; }))).includes('chair: the rig names chair-seat, which the art has not'));
  // an index that does not parse
  assert.ok(artFaults(swap('meshes.json', new TextEncoder().encode('{}'))).includes('meshes: mesh index: version is not 1'));
  // no part has a map
  assert.ok(artFaults(swap('meshes.json', text((j) => { for (const n of ['chair-back', 'chair-seat', 'chair-rear']) j.parts[n]!.map = null; }))).includes('wear-chair.webp: no part of chair has a map'));
});
