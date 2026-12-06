/**
 * Kick Me's rendered art (docs/plans/2026-12-06-kick-me-renders-plan.md, Task 3; the pipeline is
 * docs/research/2026-12-06-kick-me-renders/kick-me.py): each sheet is four layers (shade, uv, tape, shadow) laid out as one horizontal
 * strip, and manifest.json says how many frames each holds and how big a frame is. The test reads the WebP headers alone
 * (tools/art-files.mjs) and holds each layer's width to frames times the frame's width and its height to the frame's; shade, tape and
 * shadow carry alpha, uv carries none (it is opaque, an uncovered pixel packs to (0, 0, 0)); the flat sheet and the sprite strips
 * match their sizes in the manifest; nothing is animated; and the whole folder is at most 900 KB.
 * `artFaults` is pure over a manifest and a way to read a file, so the last test drives it red with a manifest that claims 9 kick1
 * frames, a uv with alpha swapped in for a tape, and art that is too big.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { webpInfo } from '../../../../tools/art-files.mjs';

const art = path.join(path.dirname(fileURLToPath(import.meta.url)), 'art');
const BUDGET = 900 * 1024;
const LAYERS = ['shade', 'uv', 'tape', 'shadow'] as const;

interface Size { w: number; h: number }
interface Sprite { file: string; cell: Size; count: number; mask: string }
interface Manifest {
  frame: Size;
  exposure: number;
  border: number;
  below: number;
  stages: { box: { x: number; y: number; w: number; h: number } }[];
  sheets: Record<string, { frames: number; fps?: number; impact?: number; layers: string[] }>;
  sheet: { file: string; w: number; h: number };
  sprites: { soles: Sprite; splotches: Sprite; grain: { file: string; w: number; h: number } };
}

/** Every fault of the art, as lines naming the file and the predicate; [] when all is well. */
export function artFaults(manifest: Manifest, read: (file: string) => Buffer): string[] {
  const out: string[] = [];
  let total = 0;
  const look = (name: string) => {
    const bytes = read(name);
    total += bytes.length;
    const info = webpInfo(bytes);
    if ('fault' in info) { out.push(`${name}: ${info.fault}`); return null; }
    if (info.animated) out.push(`${name}: is animated; art is one still image`);
    return info;
  };
  const size = (name: string, info: { width: number; height: number }, w: number, h: number) => {
    if (info.width !== w) out.push(`${name}: is ${info.width} px wide, not ${w}`);
    if (info.height !== h) out.push(`${name}: is ${info.height} px tall, not ${h}`);
  };
  for (const [sheet, spec] of Object.entries(manifest.sheets)) {
    if (spec.layers.join() !== LAYERS.join()) out.push(`${sheet}: its layers are ${spec.layers.join()}, not ${LAYERS.join()}`);
    for (const layer of spec.layers) {
      const name = `${sheet}-${layer}.webp`;
      const info = look(name);
      if (!info) continue;
      size(name, info, spec.frames * manifest.frame.w, manifest.frame.h);
      if (layer === 'uv' && info.alpha) out.push(`${name}: has an alpha channel; the uv layer is opaque and an uncovered pixel is (0, 0, 0)`);
      if (layer !== 'uv' && !info.alpha) out.push(`${name}: has no alpha`);
    }
  }
  const sheet = look(manifest.sheet.file);
  if (sheet) size(manifest.sheet.file, sheet, manifest.sheet.w, manifest.sheet.h);
  for (const [key, s] of Object.entries({ soles: manifest.sprites.soles, splotches: manifest.sprites.splotches })) {
    const info = look(s.file);
    if (!info) continue;
    size(s.file, info, s.count * s.cell.w, s.cell.h);
    if (s.mask === 'alpha' && !info.alpha) out.push(`${s.file}: the manifest says ${key} are masks in alpha, and the file has no alpha`);
  }
  const grain = look(manifest.sprites.grain.file);
  if (grain) size(manifest.sprites.grain.file, grain, manifest.sprites.grain.w, manifest.sprites.grain.h);
  if (total > BUDGET) out.push(`the art totals ${total} bytes, over the ${BUDGET} budget`);
  return out;
}

const manifest: Manifest = JSON.parse(fs.readFileSync(path.join(art, 'manifest.json'), 'utf8'));
const readReal = (file: string) => fs.readFileSync(path.join(art, file));

test('every sheet is its frames wide and one frame tall, uv opaque and the rest with alpha, still, the sprites sized, and the art at most 900 KB', () => {
  assert.deepEqual(artFaults(manifest, readReal), []);
});

test('the manifest names the four sheets, the impact frames, the exposure and where the sign stands', () => {
  assert.deepEqual(Object.keys(manifest.sheets).sort(), ['kick1', 'kick2', 'kick3', 'rest']);
  assert.deepEqual(Object.values(manifest.sheets).map((s) => s.frames), [4, 8, 8, 14]);
  assert.equal(manifest.sheets['kick1']!.impact, 2);
  assert.equal(manifest.sheets['kick2']!.impact, 2);
  assert.equal(manifest.sheets['kick3']!.impact, 2);
  assert.equal(manifest.sheets['kick3']!.fps, 24);
  assert.equal(manifest.exposure, 2);
  assert.equal(manifest.stages.length, 4);
  assert.ok(manifest.border > 0 && manifest.border < manifest.frame.h, 'the border line is inside the frame');
  assert.ok(manifest.below > 0.3 && manifest.below < 1.2, `below is a share of the sign's width (${manifest.below})`);
  for (const s of manifest.stages) assert.ok(s.box.x >= 0 && s.box.y >= 0 && s.box.x + s.box.w <= manifest.frame.w && s.box.y + s.box.h <= manifest.frame.h, 'a stage fits in the frame');
});

test('the guard is red on a manifest that claims 9 kick1 frames, on a tape layer without alpha, and on art that is too big', () => {
  const nine: Manifest = { ...manifest, sheets: { ...manifest.sheets, kick1: { ...manifest.sheets['kick1']!, frames: 9 } } };
  const faults = artFaults(nine, readReal);
  assert.ok(faults.length > 0 && faults.every((l) => l.startsWith('kick1-')), faults.join('\n'));
  for (const layer of ['shade', 'uv', 'tape', 'shadow']) assert.ok(faults.some((l) => l.startsWith(`kick1-${layer}.webp: is `) && / px wide, not \d+/u.test(l)), `${layer}: ${faults.join('\n')}`);
  const swapped = artFaults(manifest, (f) => readReal(f === 'rest-tape.webp' ? 'rest-uv.webp' : f));
  assert.deepEqual(swapped.map((l) => l.replace(/ px wide.*$/u, '')).filter((l) => /has no alpha/u.test(l)), ['rest-tape.webp: has no alpha']);
  const fat = artFaults(manifest, (f) => Buffer.concat([readReal(f), Buffer.alloc(BUDGET)]));
  assert.ok(fat.some((l) => l.includes(`over the ${BUDGET} budget`)), fat.join('\n'));
});
