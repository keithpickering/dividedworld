/**
 * Present For You's rendered art (docs/plans/2026-12-05-present-renders-plan.md, Task 2; the pipeline is
 * docs/research/2026-12-05-present-renders/present.py): each sheet is three or four layers (paper, ribbon, shine, and inside for the open and lid sheets) laid out as one horizontal strip,
 * and manifest.json says how many frames each holds and how big. The test reads the WebP headers alone (tools/art-files.mjs) and holds the
 * sheet's width to frames times the frame's width, its height to the frame's, alpha, no animation, and the whole folder to 700 KB (the frame is 320 x 400 since docs/plans/2026-12-13-paper-confetti-plan.md, Task 3, so the box is sharp at 10.5rem on a dense screen).
 * `artFaults` is pure over a manifest and a way to read a file, so the last test drives it red with a manifest that claims 7 shake frames.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { webpInfo } from '../../../../tools/art-files.mjs';

const art = path.join(path.dirname(fileURLToPath(import.meta.url)), 'art');
const BUDGET = 700 * 1024;

interface Size { w: number; h: number }
interface Manifest { frame: Size; exposure: number; sheets: Record<string, { frames: number; fps?: number; frame?: Size; layers: string[] }> }

/** Every fault of the art, as lines naming the file and the predicate; [] when all is well. */
export function artFaults(manifest: Manifest, read: (file: string) => Buffer): string[] {
  const out: string[] = [];
  let total = 0;
  for (const [sheet, spec] of Object.entries(manifest.sheets)) {
    const frame = spec.frame ?? manifest.frame;
    for (const layer of spec.layers) {
      const name = `${sheet}-${layer}.webp`;
      const bytes = read(name);
      total += bytes.length;
      const info = webpInfo(bytes);
      if ('fault' in info) { out.push(`${name}: ${info.fault}`); continue; }
      if (info.width !== spec.frames * frame.w) out.push(`${name}: is ${info.width} px wide, not ${spec.frames} frames of ${frame.w} (${spec.frames * frame.w})`);
      if (info.height !== frame.h) out.push(`${name}: is ${info.height} px tall, not the frame's ${frame.h}`);
      if (!info.alpha) out.push(`${name}: has no alpha`);
      if (info.animated) out.push(`${name}: is animated; a sheet is one still image`);
    }
  }
  if (total > BUDGET) out.push(`the sheets total ${total} bytes, over the ${BUDGET} budget`);
  return out;
}

const manifest: Manifest = JSON.parse(fs.readFileSync(path.join(art, 'manifest.json'), 'utf8'));
const readReal = (file: string) => fs.readFileSync(path.join(art, file));

test('every sheet is its frames wide and one frame tall, with alpha, still, and the art is at most 700 KB', () => {
  assert.deepEqual(artFaults(manifest, readReal), []);
});

test('the manifest names the four sheets and where the page launches the lid and puffs the mouth', () => {
  assert.deepEqual(Object.keys(manifest.sheets).sort(), ['lid', 'open', 'rest', 'shake']);
  assert.equal(manifest.exposure, 2);
  for (const k of ['lidFrom', 'mouth', 'cardboard']) assert.ok(k in manifest, `manifest has ${k}`);
  assert.match((manifest as unknown as { cardboard: string }).cardboard, /^#[0-9a-f]{6}$/u);
});

test('the guard is red on a manifest that claims 7 shake frames, and on art that is too big', () => {
  const seven: Manifest = { ...manifest, sheets: { ...manifest.sheets, shake: { ...manifest.sheets['shake']!, frames: 7 } } };
  const faults = artFaults(seven, readReal);
  assert.equal(faults.length, 3, faults.join('\n'));
  assert.match(faults[0]!, /^shake-paper\.webp: is \d+ px wide, not 7 frames of 320/u);
  const fat = artFaults(manifest, (f) => Buffer.concat([readReal(f), Buffer.alloc(BUDGET)]));
  assert.ok(fat.some((l) => /over the 716800 budget/u.test(l)), fat.join('\n'));
});
