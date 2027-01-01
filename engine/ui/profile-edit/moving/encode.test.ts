/** The order of a moving file's frames: what is drawn, kept, written, merged and refused, on a canvas of plain arrays. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readMoving } from '../../../rules/moving-avatar.ts';
import { encodeFrames, overGround, type Pixels, type Stage } from './encode.ts';
import type { SplitFrame } from './split.ts';
import type { Motion } from './motion.ts';
import type { Box } from './assemble.ts';

type Moves = Extract<Motion, { kind: 'moves' }>;
const W = 8;
const H = 6;

/** A frame whose `file` holds its red value; it paints its whole box that shade. */
const frame = (red: number, over: Partial<SplitFrame> = {}): SplitFrame => ({ x: 0, y: 0, width: W, height: H, ms: 100, after: 'keep', over: true, file: new Uint8Array([red]), type: 'image/x', ...over });
const motion = (frames: SplitFrame[], keep = frames.map((f, index) => ({ index, ms: f.ms }))): Moves => ({ kind: 'moves', width: W, height: H, frames, keep });

const u = (n: number, bytes: number) => Array.from({ length: bytes }, (_, i) => (n >>> (8 * i)) & 255);
const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0));
/** A lossless still WebP of this size, with `extra` bytes of picture data. */
function still(w: number, h: number, extra = 1): Uint8Array {
  const data = [0x2f, ...u((w - 1) | ((h - 1) << 14), 4), ...new Array<number>(extra).fill(0)];
  const body = [...ascii('WEBP'), ...ascii('VP8L'), ...u(data.length, 4), ...data, ...(data.length % 2 ? [0] : [])];
  return new Uint8Array([...ascii('RIFF'), ...u(body.length, 4), ...body]);
}

function stage(options: { bytes?: number; fail?: boolean } = {}) {
  const canvas = new Uint8ClampedArray(W * H * 4);
  const log: string[] = [];
  const encoded: Pixels[] = [];
  let open = 0;
  const each = (box: Box, fn: (i: number) => void) => {
    for (let y = box.y; y < Math.min(H, box.y + box.height); y++) for (let x = box.x; x < Math.min(W, box.x + box.width); x++) fn((y * W + x) * 4);
  };
  const s: Stage<SplitFrame> = {
    open: async (f) => { if (options.fail) throw new Error('no'); open++; assert.equal(open, 1, 'one frame open at a time'); return f; },
    close: () => { open--; },
    draw: (f) => each(f, (i) => canvas.set([f.file[0]!, 0, 0, 255], i)),
    clear: (box) => each(box, (i) => canvas.fill(0, i, i + 4)),
    save: (box) => {
      const kept: [number, Uint8ClampedArray][] = [];
      each(box, (i) => kept.push([i, canvas.slice(i, i + 4)]));
      return () => { for (const [i, p] of kept) canvas.set(p, i); };
    },
    cut: () => ({ data: canvas.slice(), width: W, height: H }),
    cells: () => canvas.slice(0, 4),
    encode: async (p) => { encoded.push(p); return still(p.width, p.height, options.bytes ?? 1); },
    pause: async () => { log.push('pause'); },
  };
  return { s, log, encoded, closed: () => open === 0 };
}

const out = { width: W, height: H };
const LIMIT = 1_000_000;
/** Each written frame as [x, y, width, height, ms]. */
function written(file: Uint8Array | null): number[][] {
  assert.ok(file);
  const at = (p: number) => file[p]! | (file[p + 1]! << 8) | (file[p + 2]! << 16);
  const frames: number[][] = [];
  for (let p = 44; p < file.length;) {
    const size = at(p + 4);
    frames.push([at(p + 8) * 2, at(p + 11) * 2, at(p + 14) + 1, at(p + 17) + 1, at(p + 20)]);
    p += 8 + size + (size % 2);
  }
  return frames;
}
const reds = (p: Pixels) => Array.from({ length: p.width * p.height }, (_, i) => p.data[i * 4]!);

test('the first frame is written whole, then only what changed since the last written cut', async () => {
  const s = stage();
  const made = await encodeFrames(s.s, motion([frame(10), frame(20, { x: 2, y: 2, width: 2, height: 2 })]), out, LIMIT);
  assert.deepEqual(written(made.file), [[0, 0, W, H, 100], [2, 2, 2, 2, 100]]);
  assert.equal(readMoving(made.file!).ok, true);
  assert.deepEqual(reds(s.encoded[1]!), [20, 20, 20, 20]);
  assert.equal(s.closed(), true);
});

test('what changed is told from the last written cut, not the first', async () => {
  const made = await encodeFrames(stage().s, motion([frame(10), frame(20), frame(10)]), out, LIMIT);
  assert.deepEqual(written(made.file).map((f) => f[4]), [100, 100, 100]);
});

test('a frame that changes nothing lends its time to the one before', async () => {
  const made = await encodeFrames(stage().s, motion([frame(10), frame(10, { ms: 30 }), frame(20)]), out, LIMIT);
  assert.deepEqual(written(made.file).map((f) => f[4]), [130, 100]);
});

test('where one frame would be left, the last is written as a 2 by 2 box', async () => {
  const s = stage();
  const made = await encodeFrames(s.s, motion([frame(10), frame(10, { ms: 30 }), frame(10, { ms: 40 })]), out, LIMIT);
  assert.deepEqual(written(made.file), [[0, 0, W, H, 130], [0, 0, 2, 2, 40]]);
  assert.deepEqual([s.encoded[1]!.width, s.encoded[1]!.height], [2, 2]);
  assert.equal(readMoving(made.file!).ok, true);
});

test('a dropped frame still changes the canvas, by its disposal', async () => {
  const small = { x: 0, y: 0, width: 2, height: 2 };
  /* Frames 1 and 2 are not kept: 1 clears its box after showing, 2 is put back. Frame 3 draws elsewhere. */
  const frames = [frame(10), frame(20, { ...small, after: 'clear' }), frame(30, { x: 4, y: 0, width: 2, height: 2, after: 'restore' }), frame(40, { x: 6, y: 4, width: 2, height: 2 })];
  const s = stage();
  const made = await encodeFrames(s.s, motion(frames, [{ index: 0, ms: 300 }, { index: 3, ms: 100 }]), out, LIMIT);
  assert.deepEqual(written(made.file), [[0, 0, W, H, 300], [0, 0, W, H, 100]]);
  const second = s.encoded[1]!;
  const red = (x: number, y: number) => second.data[(y * W + x) * 4];
  assert.equal(red(0, 0), 0, 'cleared');
  assert.equal(red(4, 0), 10, 'restored');
  assert.equal(red(6, 4), 40, 'drawn');
});

test('a frame that does not blend clears its box first', async () => {
  const s = stage();
  const cleared: Box[] = [];
  const clear = s.s.clear;
  s.s.clear = (box) => { cleared.push(box); clear(box); };
  await encodeFrames(s.s, motion([frame(10), frame(20, { x: 2, width: 2, height: 2, over: false })]), out, LIMIT);
  assert.deepEqual(cleared.map((b) => [b.x, b.y, b.width, b.height]), [[2, 0, 2, 2]]);
});

test('frames are counted as the kept ones are done, and the page gets a turn between frames', async () => {
  const s = stage();
  const counts: string[] = [];
  await encodeFrames(s.s, motion([frame(1), frame(2), frame(3)], [{ index: 0, ms: 200 }, { index: 2, ms: 100 }]), out, LIMIT, (done, total) => counts.push(`${done}/${total}`));
  assert.deepEqual(counts, ['1/2', '2/2']);
  assert.equal(s.log.length, 3);
  counts.length = 0;
  /* One that changes nothing is counted too. */
  await encodeFrames(stage().s, motion([frame(1), frame(1), frame(2)]), out, LIMIT, (done, total) => counts.push(`${done}/${total}`));
  assert.deepEqual(counts, ['1/3', '2/3', '3/3']);
});

test('a pass stops once the finished file would be past the limit', async () => {
  const frames = [1, 2, 3, 4, 5].map((n) => frame(n));
  const whole = (await encodeFrames(stage({ bytes: 101 }).s, motion(frames), out, LIMIT)).file!.length;
  assert.equal((await encodeFrames(stage({ bytes: 101 }).s, motion(frames), out, whole)).file!.length, whole);
  const s = stage({ bytes: 101 });
  assert.deepEqual(await encodeFrames(s.s, motion(frames), out, whole - 1), { file: null, flashes: false });
  const early = stage({ bytes: 101 });
  await encodeFrames(early.s, motion(frames), out, 300);
  assert.equal(early.encoded.length, 2);
});

test('a 2 by 2 last frame past the limit gives no file', async () => {
  const frames = [frame(10), frame(10)];
  const whole = (await encodeFrames(stage().s, motion(frames), out, LIMIT)).file!.length;
  assert.equal((await encodeFrames(stage().s, motion(frames), out, whole - 1)).file, null);
});

test('flashing is judged over the kept cuts and their times', async () => {
  const strobe = motion([frame(0, { ms: 50 }), frame(255, { ms: 50 })]);
  assert.equal((await encodeFrames(stage().s, strobe, out, LIMIT)).flashes, true);
  assert.equal((await encodeFrames(stage().s, motion([frame(0, { ms: 500 }), frame(255, { ms: 500 })]), out, LIMIT)).flashes, false);
});

test('a frame that cannot be opened throws, and one that cannot be drawn is still closed', async () => {
  await assert.rejects(encodeFrames(stage({ fail: true }).s, motion([frame(1), frame(2)]), out, LIMIT));
  const s = stage();
  s.s.draw = () => { throw new Error('draw'); };
  await assert.rejects(encodeFrames(s.s, motion([frame(1), frame(2)]), out, LIMIT));
  assert.equal(s.closed(), true);
});

test('an onFrame that throws stops the pass at once, with the frame closed', async () => {
  const s = stage();
  const stop = new Error('left');
  await assert.rejects(encodeFrames(s.s, motion([frame(1), frame(2), frame(3)]), out, LIMIT, () => { throw stop; }), stop);
  assert.equal(s.closed(), true);
  assert.equal(s.encoded.length, 1);
});

test('a see-through picture is laid on a light ground and a dark one as a page shows it', () => {
  const cells = Uint8ClampedArray.from([0, 0, 0, 0, 0, 100, 255, 255, 0, 50, 255, 51]);
  assert.deepEqual([...overGround(cells, 255)], [255, 255, 255, 255, 0, 100, 255, 255, 204, 214, 255, 255]);
  assert.deepEqual([...overGround(cells, 0)], [0, 0, 0, 255, 0, 100, 255, 255, 0, 10, 51, 255]);
});

test('black that comes and goes over nothing flashes', async () => {
  const blink = motion([frame(0, { ms: 50, after: 'clear' }), frame(0, { ms: 50, x: 1, width: W - 1 })]);
  assert.equal((await encodeFrames(stage().s, blink, out, LIMIT)).flashes, true);
});

test('white that comes and goes over nothing flashes, as a dark theme shows it', async () => {
  const s = stage();
  s.s.cells = () => (s.encoded.length % 2 ? Uint8ClampedArray.from([0, 0, 0, 0]) : Uint8ClampedArray.from([255, 255, 255, 255]));
  const blink = (ms: number) => motion([frame(0, { ms }), frame(255, { ms })]);
  assert.equal((await encodeFrames(s.s, blink(50), out, LIMIT)).flashes, true);
  assert.equal((await encodeFrames(s.s, blink(500), out, LIMIT)).flashes, false, 'slowly');
});
