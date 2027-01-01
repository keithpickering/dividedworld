/** What look.acceptance.test.ts leaves out. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import zlib from 'node:zlib';
import { lookAt, type Look } from './look.ts';
import { decodePng } from './png.ts';

const ascii = (s: string) => [...Buffer.from(s)];
const u16 = (n: number) => [n & 255, (n >> 8) & 255];
const be32 = (n: number) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];

/** Literals only, cleared before the code size would grow, so each code is 3 bits. Colors: red, green, blue, black. */
function lzw(w: number, h: number, color: number, min = 2): number[] {
  const bytes: number[] = [];
  let held = 0;
  let bits = 0;
  const emit = (code: number) => {
    held |= code << bits;
    bits += 3;
    while (bits >= 8) { bytes.push(held & 255); held >>>= 8; bits -= 8; }
  };
  for (let i = 0; i < w * h; i++) {
    if (i % 2 === 0) emit(4);
    emit(color);
  }
  emit(5);
  if (bits) bytes.push(held);
  const out = [min];
  for (let at = 0; at < bytes.length; at += 255) {
    const block = bytes.slice(at, at + 255);
    out.push(block.length, ...block);
  }
  return [...out, 0];
}
interface Frame { w: number; h: number; x?: number; y?: number; color: number; cs?: number; min?: number }
const gif = (width: number, height: number, frames: Frame[]) => new Uint8Array([
  ...ascii('GIF89a'), ...u16(width), ...u16(height), 0x81, 0, 0, 255, 0, 0, 0, 255, 0, 0, 0, 255, 0, 0, 0,
  ...frames.flatMap((f) => {
    const data = lzw(f.w, f.h, f.color, f.min);
    return [0x21, 0xf9, 4, 4, ...u16(f.cs ?? 10), 0, 0, 0x2c, ...u16(f.x ?? 0), ...u16(f.y ?? 0), ...u16(f.w), ...u16(f.h), 0, ...data];
  }),
  0x3b,
]);
const chunk = (type: string, data: number[]) => {
  const body = new Uint8Array([...ascii(type), ...data]);
  return [...be32(data.length), ...body, ...be32(zlib.crc32(body))];
};
/** An APNG of one color a frame, each the canvas's size and kept. */
function apng(w: number, h: number, frames: { rgba: number[]; over: boolean }[]) {
  let seq = 0;
  return new Uint8Array([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...chunk('IHDR', [...be32(w), ...be32(h), 8, 6, 0, 0, 0]), ...chunk('acTL', [...be32(frames.length), ...be32(0)]),
    ...frames.flatMap((f, i) => {
      const control = chunk('fcTL', [...be32(seq++), ...be32(w), ...be32(h), ...be32(0), ...be32(0), 0, 10, 0, 100, 0, f.over ? 1 : 0]);
      const data = [...zlib.deflateSync(new Uint8Array(Array.from({ length: h }, () => [0, ...Array.from({ length: w }, () => f.rgba).flat()]).flat()))];
      return [...control, ...(i ? chunk('fdAT', [...be32(seq++), ...data]) : chunk('IDAT', data))];
    }),
    ...chunk('IEND', []),
  ]);
}

const RED = [255, 0, 0];
const GREEN = [0, 255, 0];
const WHITE = [255, 255, 255];
async function seen(picture: Look['pictures'][number]) {
  const got = (await decodePng(picture.bytes))!;
  return { width: got.width, height: got.height, at: (x: number, y: number) => [...got.rgba.subarray((y * got.width + x) * 4, (y * got.width + x) * 4 + 3)] };
}
const asItIs = (look: Look, bytes: Uint8Array, type: string) => assert.deepEqual(look, { pictures: [{ type, bytes }], moving: null, decoded: 0 });

test('a GIF frame that runs off the canvas is cut at its edge', async () => {
  const look = await lookAt(gif(4, 4, [{ w: 4, h: 4, color: 0 }, { w: 4, h: 4, x: 3, y: 2, color: 1 }, { w: 2, h: 2, x: 9, y: 9, color: 1 }]), 'image/gif');
  assert.equal(look.pictures.length, 3);
  for (const picture of look.pictures.slice(1)) {
    const got = await seen(picture);
    const by = got.width / 4;
    for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) assert.deepEqual(got.at(x * by, y * by), x === 3 && y >= 2 ? GREEN : RED, `${x},${y}`);
  }
});

test('a still GIF whose image leaves its screen is sent as it is', async () => {
  const bytes = gif(4, 4, [{ w: 4, h: 4, x: 1, color: 0 }]);
  asItIs(await lookAt(bytes, 'image/gif'), bytes, 'image/gif');
});

test('a film with a frame that cannot be decoded, or cut short, is sent as it is', async () => {
  const bad = gif(4, 4, [{ w: 4, h: 4, color: 0 }, { w: 4, h: 4, color: 0, min: 9 }]);
  asItIs(await lookAt(bad, 'image/gif'), bad, 'image/gif');
  const cut = gif(4, 4, [{ w: 4, h: 4, color: 0 }, { w: 4, h: 4, color: 1 }]).slice(0, -8);
  asItIs(await lookAt(cut, 'image/gif'), cut, 'image/gif');
});

test('bytes that are no picture are sent as they are', async () => {
  const none = new Uint8Array(0);
  for (const type of ['image/gif', 'image/png', 'image/webp', 'image/jpeg']) asItIs(await lookAt(none, type), none, type);
});

test('a frame larger than its canvas costs its own pixels', async () => {
  /* 2000 by 2000 frames on a canvas of one pixel: twelve come within 50,000,000. */
  const one = gif(1, 1, [{ w: 2000, h: 2000, color: 0 }]);
  const image = [...one.subarray(25, -1)];
  const bytes = new Uint8Array([...one.subarray(0, 25), ...Array.from({ length: 14 }, () => image).flat(), 0x3b]);
  const look = await lookAt(bytes, 'image/gif');
  assert.equal(look.decoded, 48_000_000);
  assert.deepEqual(look.moving, { frames: 8, ms: 1200 });
});

test('a frame sent twice is written once', async () => {
  const look = await lookAt(gif(2, 2, [{ w: 2, h: 2, color: 0, cs: 100 }, ...Array<Frame>(8).fill({ w: 2, h: 2, color: 1, cs: 2 })]), 'image/gif');
  assert.equal(look.pictures.length, 8);
  assert.equal(look.pictures[1]!.bytes, look.pictures[0]!.bytes);
  assert.deepEqual((await seen(look.pictures[7]!)).at(0, 0), GREEN);
});

test('a half-clear frame is blended with what is there, or with white when it takes its place', async () => {
  for (const [over, second] of [[true, [127, 128, 0]], [false, [127, 255, 127]]] as const) {
    const look = await lookAt(apng(2, 2, [{ rgba: [255, 0, 0, 255], over: false }, { rgba: [0, 255, 0, 128], over }]), 'image/png');
    assert.deepEqual((await seen(look.pictures[0]!)).at(0, 0), RED);
    assert.deepEqual((await seen(look.pictures[1]!)).at(0, 0), second, `over ${over}`);
  }
});

test('a clear frame lets what is under it show', async () => {
  const look = await lookAt(apng(2, 2, [{ rgba: [0, 0, 0, 0], over: false }, { rgba: [0, 0, 0, 0], over: true }]), 'image/png');
  assert.deepEqual((await seen(look.pictures[1]!)).at(1, 1), WHITE);
});

test('a moving WebP on a canvas over 4,000,000 pixels is sent as it is', async () => {
  const le = (n: number, k: number) => Array.from({ length: k }, (_, i) => Math.floor(n / 256 ** i) & 255);
  const part = (name: string, data: number[]) => [...ascii(name), ...le(data.length, 4), ...data, ...(data.length % 2 ? [0] : [])];
  const frame = part('ANMF', [...le(0, 6), ...le(2000, 3), ...le(1999, 3), ...le(100, 3), 0, ...part('VP8L', [0x2f, ...le(2000 | (1999 << 14), 4)])]);
  const body = [...ascii('WEBP'), ...part('VP8X', [2, 0, 0, 0, ...le(2000, 3), ...le(1999, 3)]), ...frame, ...frame];
  const bytes = new Uint8Array([...ascii('RIFF'), ...le(body.length, 4), ...body]);
  asItIs(await lookAt(bytes, 'image/webp'), bytes, 'image/webp');
});

test('a picture a pixel wide and millions tall takes no more memory for its rows', async () => {
  /* Three frames of 1 by 4,000,000, in a process of their own so that its peak is theirs: about 200 MB, and 800 or more where something is made for each row. */
  const [w, h] = [1, 4_000_000];
  const data = [...zlib.deflateSync(new Uint8Array(h * 5))];
  const control = (seq: number, dispose: number) => chunk('fcTL', [...be32(seq), ...be32(w), ...be32(h), ...be32(0), ...be32(0), 0, 10, 0, 100, dispose, 1]);
  const bytes = new Uint8Array([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...chunk('IHDR', [...be32(w), ...be32(h), 8, 6, 0, 0, 0]), ...chunk('acTL', [...be32(3), ...be32(0)]),
    ...control(0, 0), ...chunk('IDAT', data), ...control(1, 1), ...chunk('fdAT', [...be32(2), ...data]), ...control(3, 2), ...chunk('fdAT', [...be32(4), ...data]), ...chunk('IEND', []),
  ]);
  const source = `const { lookAt } = await import(process.argv[1]);
    const look = await lookAt(new Uint8Array((await import('node:fs')).readFileSync(0)), 'image/png');
    console.log(JSON.stringify([look.decoded, look.pictures.length, process.resourceUsage().maxRSS < 500_000]));`;
  const child = spawnSync(process.execPath, ['--experimental-strip-types', '--no-warnings', '--input-type=module', '-e', source, new URL('./look.ts', import.meta.url).href], { input: bytes, encoding: 'utf8' });
  assert.equal(child.stdout.trim(), '[12000000,3,true]', child.stderr);
});

test('a JPEG or a WebP is never read as a PNG, whatever it holds', async () => {
  const bytes = apng(2, 2, [{ rgba: [255, 0, 0, 255], over: false }]);
  bytes.set([0xff, 0xd8, 0xff]);
  for (const type of ['image/jpeg', 'image/webp']) asItIs(await lookAt(bytes, type), bytes, type);
});
