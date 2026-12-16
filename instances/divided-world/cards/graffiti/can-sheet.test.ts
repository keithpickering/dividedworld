/**
 * The can's pictures (docs/plans/2026-12-13-graffiti-wet-paint-plan.md, Task 3): both are n * 144 px square, the paint mask is white
 * wherever it is not clear, in every cell a painted pixel lies within 12 px of the nozzle's tip (the ring under the nozzle) and the tip itself is not on paint (so the tip is
 * where CAN_SHEET says), and the two weigh at most 160 KB together. `sheetFaults` is pure over decoded sheets, so the last test hands it
 * poisoned ones.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { initWebp } from '../../../../tools/webp-wasm.mjs';
import { CAN_SHEET, CAN_UPRIGHT } from './can-sheet.ts';

const dir = path.dirname(fileURLToPath(import.meta.url));
const PX = 144;
const REACH = 12;
const BUDGET = 160 * 1024;

interface Pic { width: number; height: number; data: Uint8ClampedArray }

export function sheetFaults(paint: Pic, over: Pic, bytes: number): string[] {
  const faults: string[] = [];
  const side = CAN_SHEET.n * PX;
  for (const [name, p] of [['paint', paint], ['over', over]] as const) {
    if (p.width !== side || p.height !== side) faults.push(`can-${name} is ${p.width}x${p.height}, not ${side}x${side}`);
  }
  if (bytes > BUDGET) faults.push(`the pictures weigh ${bytes} bytes, over ${BUDGET}`);
  if (paint.width !== side || paint.height !== side) return faults;
  for (let i = 0; i < paint.data.length; i += 4) {
    if (paint.data[i + 3] > 0 && (paint.data[i] !== 255 || paint.data[i + 1] !== 255 || paint.data[i + 2] !== 255)) {
      faults.push(`can-paint is not white at pixel ${i / 4}`);
      break;
    }
  }
  const tx = CAN_SHEET.tip.x * PX;
  const ty = CAN_SHEET.tip.y * PX;
  for (let row = 0; row < CAN_SHEET.n; row++) {
    for (let col = 0; col < CAN_SHEET.n; col++) {
      let nearest = Infinity;
      // The tip is the nozzle's, above the paint: a sheet whose tip lies inside the body would pass the reach below and be wrong.
      if (paint.data[(((row * PX + Math.floor(ty)) * side) + col * PX + Math.floor(tx)) * 4 + 3] >= 128) faults.push(`cell (${col}, ${row}): the tip lies on paint`);
      for (let y = 0; y < PX; y++) {
        for (let x = 0; x < PX; x++) {
          if (paint.data[(((row * PX + y) * side) + col * PX + x) * 4 + 3] < 128) continue;
          nearest = Math.min(nearest, Math.hypot(x + 0.5 - tx, y + 0.5 - ty));
        }
      }
      if (!(nearest <= REACH)) faults.push(`cell (${col}, ${row}): the nearest painted pixel is ${nearest.toFixed(1)} px from the tip, over ${REACH}`);
    }
  }
  return faults;
}

async function decoded(): Promise<{ paint: Pic; over: Pic; bytes: number }> {
  const { decode } = await initWebp({ encode: false });
  const a = fs.readFileSync(path.join(dir, 'can-paint.webp'));
  const b = fs.readFileSync(path.join(dir, 'can-over.webp'));
  const toBuf = (f: Buffer) => f.buffer.slice(f.byteOffset, f.byteOffset + f.byteLength);
  return { paint: await decode(toBuf(a)), over: await decode(toBuf(b)), bytes: a.length + b.length };
}

test('the committed sheet is square at n cells, white paint, a painted pixel at the tip, and light', async () => {
  const { paint, over, bytes } = await decoded();
  assert.deepEqual(sheetFaults(paint, over, bytes), []);
});

test('the upright pose is the bottom middle cell', () => {
  assert.deepEqual(CAN_UPRIGHT, { col: Math.floor(CAN_SHEET.n / 2), row: CAN_SHEET.n - 1 });
});

test('sheetFaults goes red on a wrong size, a colored mask, a far tip and a heavy file', () => {
  const side = CAN_SHEET.n * PX;
  const blank = (): Pic => ({ width: side, height: side, data: new Uint8ClampedArray(side * side * 4) });
  const paint = blank();
  paint.data[3] = 255; paint.data[0] = 200; // a painted pixel far from every tip, and not white
  const faults = sheetFaults(paint, { ...blank(), width: 10 }, BUDGET + 1);
  assert.ok(faults.some((f) => f.includes('not 720x720')));
  assert.ok(faults.some((f) => f.includes('weigh')));
  assert.ok(faults.some((f) => f.includes('not white')));
  assert.ok(faults.some((f) => f.includes('from the tip')));
  const tip = (Math.floor(CAN_SHEET.tip.y * PX) * side + Math.floor(CAN_SHEET.tip.x * PX)) * 4;
  paint.data[tip] = paint.data[tip + 1] = paint.data[tip + 2] = paint.data[tip + 3] = 255;
  assert.ok(sheetFaults(paint, blank(), 0).some((f) => f.includes('the tip lies on paint')));
});
