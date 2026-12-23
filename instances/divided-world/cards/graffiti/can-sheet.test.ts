/**
 * The can's pictures (docs/plans/2026-12-13-graffiti-wet-paint-plan.md, Task 3): both are n * 144 px square, the paint mask is white
 * wherever it is not clear, in every cell a painted pixel lies within 12 px of the nozzle's tip (the ring under the nozzle) and the tip itself is not on paint (so the tip is
 * where CAN_SHEET says), and the two weigh at most 160 KB together. `sheetFaults` is pure over decoded sheets, so the last test hands it
 * poisoned ones. The nozzle itself is in can-over: in every cell its topmost pixels are centered within NOZZLE px of the tip, so a tip off
 * by more than that is red, where the paint's reach alone would let it be 12 px out.
 *
 *   node --experimental-strip-types --no-warnings=ExperimentalWarning --test instances/divided-world/cards/graffiti/can-sheet.test.ts
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { CAN_SHEET, CAN_UPRIGHT, canPosition, poseAt } from './can-sheet.ts';

const dir = path.dirname(fileURLToPath(import.meta.url));
/** tools/webp-wasm.mjs has no types, and this file is checked by tsconfig.json, which reads no .mjs: its one call, typed here. */
const WEBP_WASM = '../../../../tools/webp-wasm.mjs';
type InitWebp = (o: { encode: boolean }) => Promise<{ decode: (b: ArrayBuffer) => Promise<Pic> }>;
const PX = 144;
const REACH = 12;
const NOZZLE = 3;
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
    if (paint.data[i + 3]! > 0 && (paint.data[i] !== 255 || paint.data[i + 1] !== 255 || paint.data[i + 2] !== 255)) {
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
      if (paint.data[(((row * PX + Math.floor(ty)) * side) + col * PX + Math.floor(tx)) * 4 + 3]! >= 128) faults.push(`cell (${col}, ${row}): the tip lies on paint`);
      for (let y = 0; y < PX; y++) {
        for (let x = 0; x < PX; x++) {
          if (paint.data[(((row * PX + y) * side) + col * PX + x) * 4 + 3]! < 128) continue;
          nearest = Math.min(nearest, Math.hypot(x + 0.5 - tx, y + 0.5 - ty));
        }
      }
      if (!(nearest <= REACH)) faults.push(`cell (${col}, ${row}): the nearest painted pixel is ${nearest.toFixed(1)} px from the tip, over ${REACH}`);
      if (over.width !== side || over.height !== side) continue;
      // The nozzle's top: can-over's first row with anything drawn in the cell, and the middle of what is drawn there.
      let top = -1;
      let sum = 0;
      let count = 0;
      for (let y = 0; y < PX && top < 0; y++) {
        for (let x = 0; x < PX; x++) if (over.data[(((row * PX + y) * side) + col * PX + x) * 4 + 3]! >= 128) { sum += x + 0.5; count++; }
        if (count > 0) top = y;
      }
      const off = top < 0 ? Infinity : Math.hypot(sum / count - tx, top + 0.5 - ty);
      if (!(off <= NOZZLE)) faults.push(`cell (${col}, ${row}): the nozzle's top is ${off.toFixed(1)} px from the tip, over ${NOZZLE}`);
    }
  }
  return faults;
}

async function decoded(): Promise<{ paint: Pic; over: Pic; bytes: number }> {
  const { initWebp } = (await import(WEBP_WASM)) as { initWebp: InitWebp };
  const { decode } = await initWebp({ encode: false });
  const a = fs.readFileSync(path.join(dir, 'can-paint.webp'));
  const b = fs.readFileSync(path.join(dir, 'can-over.webp'));
  const toBuf = (f: Buffer): ArrayBuffer => new Uint8Array(f).buffer;
  return { paint: await decode(toBuf(a)), over: await decode(toBuf(b)), bytes: a.length + b.length };
}

test('the committed sheet is square at n cells, white paint, a painted pixel at the tip, and light', async () => {
  const { paint, over, bytes } = await decoded();
  assert.deepEqual(sheetFaults(paint, over, bytes), []);
});

test('the sheet is drawn at twice the size it is shown at', () => {
  assert.equal(CAN_SHEET.cell * 2, PX);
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
  // A nozzle drawn 6 px under the tip in every cell: in the paint's reach, and red for the nozzle.
  const over = blank();
  for (let row = 0; row < CAN_SHEET.n; row++) for (let col = 0; col < CAN_SHEET.n; col++) {
    over.data[(((row * PX + Math.floor(CAN_SHEET.tip.y * PX) + 6) * side) + col * PX + Math.floor(CAN_SHEET.tip.x * PX)) * 4 + 3] = 255;
  }
  assert.equal(sheetFaults(blank(), over, 0).filter((f) => f.includes('nozzle')).length, CAN_SHEET.n * CAN_SHEET.n);
});

test('the pose is the nearest cell to the point\'s place in the post, held to the sheet', () => {
  assert.equal(poseAt(0, 0), 0);
  assert.equal(poseAt(1, 1), CAN_SHEET.n * CAN_SHEET.n - 1);
  assert.equal(poseAt(0.5, 1), CAN_UPRIGHT.row * CAN_SHEET.n + CAN_UPRIGHT.col);
  assert.equal(poseAt(-3, 4), poseAt(0, 1));
  assert.equal(canPosition(CAN_UPRIGHT.row * CAN_SHEET.n + CAN_UPRIGHT.col), '50% 100%');
});
