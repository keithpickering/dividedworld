/**
 * Console Slog's monitor art (docs/plans/2026-12-13-console-slog-monitor-plan.md, Task 2; the pipeline is
 * docs/research/2026-12-13-console-slog-renders/monitor.py). The pictures are drawn at twice the density of the CSS px the page lays them in.
 * This test decodes them (tools/webp-wasm.mjs) and holds: layout.json, the numbers the script shares with the page, equals `MONITOR`; the
 * folder is licenses.json, layout.json (neither is media, so licenses.json does not list layout.json) and exactly the pictures licenses.json
 * lists; each picture's size; the badge's plate and clear corners; the bezel's corners outside the case's own rounded outline are clear, and the case is there just inside it; no
 * case color lies inside the opening (the opening less 2 px, rounded as the screen is), only the case's shadow; the glass's alpha is at most
 * 0.08, so the phosphor (#33ff66 on #050805) keeps 10:1 with that white laid over both; and the folder is at most 80 KB. The faults are
 * pure functions, so the last tests drive them red: a lit pixel in the opening, a badge plate in the foot-left corner (the badge is badge.webp now), a case that is not clear at its corners, and a glass one step
 * over its cap. The 10:1 floor is reached only near an alpha of 0.17, so under the cap it never fails; its helper is held on known pairs instead.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { initWebp } from '../../../../tools/webp-wasm.mjs';
import { BADGE, MONITOR } from './monitor.ts';

const art = path.join(path.dirname(fileURLToPath(import.meta.url)), 'art');
const BUDGET = 80 * 1024;
const PX = 2;
const CASE_W = 240, CASE_H = 180;
/** The case's outer corner radius, CSS px: drawn by the script, and held here so a square case is red. */
const OUTER = 3;
const MAX_GLASS = 0.08;
const SIZES: Record<string, [number, number]> = {
  'bezel.webp': [CASE_W * PX, CASE_H * PX], 'glass.webp': [160 * PX, 120 * PX], 'drive-on.webp': [24 * PX, 24 * PX],
  'badge.webp': [BADGE.w * PX, BADGE.h * PX],
};

interface Pic { width: number; height: number; data: Uint8ClampedArray }
const webp = await initWebp({ encode: false });
const load = (file: string): Promise<Pic> => webp.decode(fs.readFileSync(path.join(art, file))) as Promise<Pic>;
const px = (p: Pic, x: number, y: number): [number, number, number, number] => {
  const i = (y * p.width + x) * 4;
  return [p.data[i]!, p.data[i + 1]!, p.data[i + 2]!, p.data[i + 3]!];
};

/** Signed distance from a point to a rounded rectangle centered at (cx, cy): negative inside. */
export function rrectDistance(x: number, y: number, cx: number, cy: number, w: number, h: number, r: number): number {
  const qx = Math.abs(x - cx) - (w / 2 - r), qy = Math.abs(y - cy) - (h / 2 - r);
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
}

/** Whether a pixel is case color: visible and not dark (luminance over 70 of 255). The shadow on the glass is black in alpha. */
export function isCase([r, g, b, a]: [number, number, number, number]): boolean {
  return a > 64 && 0.2126 * r + 0.7152 * g + 0.0722 * b > 70;
}

/** Whether a pixel is the badge plate's or its letters': opaque and neutral gray (the case is warm, red well over blue), neither white nor black. */
export function isPlate([r, g, b, a]: [number, number, number, number]): boolean {
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return a > 200 && Math.max(r, g, b) - Math.min(r, g, b) <= 6 && lum > 60 && lum < 200;
}

/** Faults of the bezel: its foot-left corner piece holds no badge (the badge is badge.webp, laid over the foot's middle), its opening (less 2 px, rounded as the screen is) holds no case color, its corners outside the outline are clear, and the
 *  case is there inside. */
export function bezelFaults(p: Pic): string[] {
  const out: string[] = [];
  const { edge, radius } = MONITOR;
  const ow = p.width - 2 * edge.side * PX, oh = p.height - (edge.top + edge.foot) * PX;
  const ocx = p.width / 2, ocy = edge.top * PX + oh / 2;
  let lit = 0, stray = 0;
  for (let y = 0; y < p.height; y += 1) {
    for (let x = 0; x < p.width; x += 1) {
      const at = px(p, x, y);
      if (rrectDistance(x + 0.5, y + 0.5, ocx, ocy, ow, oh, radius * PX) < -2 && isCase(at)) lit += 1;
      if (rrectDistance(x + 0.5, y + 0.5, p.width / 2, p.height / 2, p.width, p.height, OUTER * PX) > 1 && at[3] > 8) stray += 1;
    }
  }
  if (lit) out.push(`bezel.webp: ${lit} pixels inside the opening are case color; the middle is transparent but for the case's shadow`);
  if (stray) out.push(`bezel.webp: ${stray} pixels outside the case's rounded outline (radius ${OUTER} px) are not clear`);
  const { cut } = MONITOR;
  let plate = 0;
  for (let y = p.height - cut.foot * PX; y < p.height; y += 1) for (let x = 0; x < cut.side * PX; x += 1) if (isPlate(px(p, x, y))) plate += 1;
  if (plate > 20) out.push(`bezel.webp: ${plate} pixels in the foot-left corner piece are badge plate gray; the badge is its own picture`);
  const near = px(p, 3 * PX, 3 * PX);
  if (near[3] < 200) out.push(`bezel.webp: the case is not solid just inside its outline (alpha ${near[3]} at ${3 * PX}, ${3 * PX})`);
  return out;
}

/** The WCAG contrast ratio of two sRGB colors, each [r, g, b] of 255. */
export function ratio(a: number[], b: number[]): number {
  const lin = (v: number): number => { const s = v / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
  const lum = (c: number[]): number => 0.2126 * lin(c[0]!) + 0.7152 * lin(c[1]!) + 0.0722 * lin(c[2]!);
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
}

const over = (c: number[], alpha: number): number[] => c.map((v) => v * (1 - alpha) + 255 * alpha);

/** Faults of the glass: its largest alpha over the cap, or the phosphor under it (white laid over both the text and its ground) under 10:1. */
export function glassFaults(p: Pic): string[] {
  let max = 0;
  for (let i = 3; i < p.data.length; i += 4) max = Math.max(max, p.data[i]!);
  const alpha = max / 255;
  const out: string[] = [];
  if (alpha > MAX_GLASS) out.push(`glass.webp: its largest alpha is ${alpha.toFixed(4)}, over ${MAX_GLASS}`);
  const got = ratio(over([0x33, 0xff, 0x66], alpha), over([0x05, 0x08, 0x05], alpha));
  if (got < 10) out.push(`glass.webp: #33ff66 on #050805 under its shine is ${got.toFixed(2)}:1, under 10:1`);
  return out;
}

test('layout.json is MONITOR and the badge\'s BADGE, the numbers the script shares with the page', () => {
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(art, 'layout.json'), 'utf8')), { ...MONITOR, badge: BADGE });
});

test('the folder holds licenses.json, layout.json and the pictures licenses.json lists, and no other', () => {
  const licenses = JSON.parse(fs.readFileSync(path.join(art, 'licenses.json'), 'utf8')) as { files: string[] }[];
  const listed = licenses.flatMap((l) => l.files).sort();
  assert.deepEqual(listed, Object.keys(SIZES).sort());
  assert.deepEqual(fs.readdirSync(art).sort(), [...listed, 'layout.json', 'licenses.json'].sort());
});

test('each picture is its size', async () => {
  for (const [file, [w, h]] of Object.entries(SIZES)) {
    const p = await load(file);
    assert.deepEqual([file, p.width, p.height], [file, w, h]);
  }
});

test('the bezel is clear outside its outline and in its opening, and solid inside the outline', async () => {
  assert.deepEqual(bezelFaults(await load('bezel.webp')), []);
});

test('the glass is at most 0.08 in alpha, and the phosphor under it stays above 10:1', async () => {
  assert.deepEqual(glassFaults(await load('glass.webp')), []);
});

test('the drive lamp lit has pixels, and none beyond its box is drawn', async () => {
  const p = await load('drive-on.webp');
  const middle = px(p, p.width / 2, p.height / 2);
  assert.ok(middle[3] > 200, `the lit lamp is not opaque at its middle (alpha ${middle[3]})`);
  assert.ok(middle[0] > 200, `the lit lamp is not bright at its middle (red ${middle[0]})`);
  assert.ok(px(p, 0, 0)[3] < 8, 'the glow reaches the corner of its box');
});

test('the badge has its plate: opaque gray at its middle, and clear at its corners', async () => {
  const p = await load('badge.webp');
  assert.ok(isPlate(px(p, p.width / 2 - 20, p.height / 2 - 12)) || isPlate(px(p, p.width / 2 - 30, p.height / 2)), 'the plate is not there');
  let plate = 0;
  for (let y = 0; y < p.height; y += 1) for (let x = 0; x < p.width; x += 1) if (isPlate(px(p, x, y))) plate += 1;
  assert.ok(plate > 1500, `the plate and its letters are ${plate} pixels, under 1500`);
  for (const [x, y] of [[0, 0], [p.width - 1, 0], [0, p.height - 1], [p.width - 1, p.height - 1]] as const) assert.ok(px(p, x, y)[3] < 8, `the badge's corner ${x}, ${y} is not clear`);
});

test('the folder is at most 80 KB', () => {
  const total = fs.readdirSync(art).reduce((n, f) => n + fs.statSync(path.join(art, f)).size, 0);
  assert.ok(total <= BUDGET, `the art totals ${total} bytes, over the ${BUDGET} budget`);
});

test('the guards are red on a case color in the opening, a badge in the foot-left corner, a square case and a glass one step over its cap', () => {
  const blank = (w: number, h: number): Pic => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) });
  const ok = blank(480, 360);
  for (let y = 0; y < 360; y += 1) for (let x = 0; x < 480; x += 1) {
    const inCase = rrectDistance(x + 0.5, y + 0.5, 240, 180, 480, 360, OUTER * PX) < 0;
    const inOpening = rrectDistance(x + 0.5, y + 0.5, 240, 164, 416, 268, MONITOR.radius * PX) <= 0;
    if (inCase && !inOpening) ok.data.set([150, 140, 100, 255], (y * 480 + x) * 4);
  }
  assert.deepEqual(bezelFaults(ok), []);
  const lit = { ...ok, data: ok.data.slice() };
  lit.data.set([200, 190, 150, 255], (180 * 480 + 240) * 4);
  assert.deepEqual(bezelFaults(lit).map((f) => /inside the opening/.test(f)), [true]);
  const shadow = { ...ok, data: ok.data.slice() };
  shadow.data.set([0, 0, 0, 120], (180 * 480 + 240) * 4);
  assert.deepEqual(bezelFaults(shadow), []);
  const square = { ...ok, data: ok.data.slice() };
  for (let y = 0; y < 3; y += 1) for (let x = 0; x < 3; x += 1) square.data.set([150, 140, 100, 255], (y * 480 + x) * 4);
  assert.deepEqual(bezelFaults(square).map((f) => /outside the case's rounded outline/.test(f)), [true]);
  const badged = { ...ok, data: ok.data.slice() };
  for (let y = 330; y < 345; y += 1) for (let x = 40; x < 100; x += 1) badged.data.set([149, 149, 149, 255], (y * 480 + x) * 4);
  assert.deepEqual(bezelFaults(badged).map((f) => /badge plate gray/.test(f)), [true]);
  const glass = blank(4, 4);
  glass.data.set([255, 255, 255, 20], 0);
  assert.deepEqual(glassFaults(glass), []);
  glass.data.set([255, 255, 255, 21], 4);
  assert.deepEqual(glassFaults(glass).map((f) => /over 0\.08/.test(f)), [true]);
});

test('the contrast helper is WCAG\'s, so the 10:1 floor is measured as the plan means it', () => {
  assert.ok(Math.abs(ratio([255, 255, 255], [0, 0, 0]) - 21) < 1e-9);
  assert.ok(Math.abs(ratio([0, 0, 0], [255, 255, 255]) - 21) < 1e-9);
  assert.ok(Math.abs(ratio([119, 119, 119], [255, 255, 255]) - 4.48) < 0.01);
});
