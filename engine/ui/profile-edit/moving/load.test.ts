/** What of a file or a stored address moves: what is read, what is held, and what a still picture costs. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fitsMotion, motionOfFile, motionOfStored, UNREADABLE } from './load.ts';
import { planMotion, type Motion } from './motion.ts';

const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0));
const u16 = (n: number) => [n & 255, (n >> 8) & 255];
/** A GIF of `n` images of one pixel. */
const gif = (n: number) => new Uint8Array([...ascii('GIF89a'), ...u16(1), ...u16(1), 0x80, 0, 0, 0, 0, 0, 255, 255, 255,
  ...Array.from({ length: n }, () => [0x2c, 0, 0, 0, 0, ...u16(1), ...u16(1), 0, 2, 2, 0x44, 0x01, 0]).flat(), 0x3b]);
const TOO_BIG = (planMotion(20_000_001, { kind: 'moves', width: 1, height: 1, frames: [] }) as { why: string }).why;

/** A file that says it is `size` bytes and remembers which parts were read. */
function file(bytes: Uint8Array, size = bytes.length) {
  const read: number[] = [];
  const blob = {
    size,
    slice: (from: number, to: number) => { read.push(to - from); return new Blob([bytes.slice(from, to) as BlobPart]); },
    arrayBuffer: async () => { read.push(size); return bytes.slice().buffer; },
  } as unknown as Blob;
  return { blob, read };
}

test('a picture of a kind that cannot move is not read past its first bytes', async () => {
  const jpeg = file(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0, 0]), 9_000_000);
  assert.deepEqual(await motionOfFile(jpeg.blob), { kind: 'still' });
  assert.deepEqual(jpeg.read, [12]);
});

test('a GIF that moves is split and planned', async () => {
  const got = await motionOfFile(file(gif(3)).blob);
  assert.equal(got.kind, 'moves');
  assert.equal((got as Extract<Motion, { kind: 'moves' }>).keep.length, 3);
  assert.deepEqual(await motionOfFile(file(gif(1)).blob), { kind: 'still' });
});

test('over 20,000,000 bytes only a part is read: a moving picture is too big, a still one stays a still one', async () => {
  const moving = file(gif(3), 20_000_001);
  assert.deepEqual(await motionOfFile(moving.blob), { kind: 'held', why: TOO_BIG });
  const still = file(gif(1), 30_000_000);
  assert.deepEqual(await motionOfFile(still.blob), { kind: 'still' });
  for (const { read } of [moving, still]) assert.ok(read.every((n) => n < 20_000_000));
  const edge = file(gif(3), 20_000_000);
  assert.equal((await motionOfFile(edge.blob)).kind, 'moves');
});

test('a stored address that does not say it moves is not fetched', async () => {
  assert.equal(await motionOfStored('https://x.test/a.webp', () => { throw new Error('fetched'); }), undefined);
});

test('a stored moving file is fetched from beside its still', async () => {
  const asked: string[] = [];
  const got = await motionOfStored('https://x.test/a.moves.webp', async (url) => { asked.push(url); return new Response(gif(2) as BlobPart); });
  assert.deepEqual(asked, ['https://x.test/a.moving.webp']);
  assert.equal(got?.kind, 'moves');
});

test('a stored moving file that cannot be read back is held, never an error', async () => {
  const held = { kind: 'held', why: UNREADABLE };
  for (const answer of [
    async () => new Response(gif(2) as BlobPart, { status: 404 }),
    async () => new Response(gif(1) as BlobPart),
    async () => { throw new TypeError('offline'); },
  ]) assert.deepEqual(await motionOfStored('https://x.test/a.moves.webp', answer), held);
});

test('the split has to be the size the browser opened the picture at', () => {
  const moves = (width: number, height: number) => ({ width, height });
  assert.equal(fitsMotion({ width: 100, height: 100 }, moves(100, 100), 'size'), true);
  assert.equal(fitsMotion({ width: 200, height: 200 }, moves(100, 100), 'size'), false);
  assert.equal(fitsMotion({ width: 100, height: 101 }, moves(100, 100), 'size'), true);
  assert.equal(fitsMotion({ width: 100, height: 102 }, moves(100, 100), 'size'), false);
  assert.equal(fitsMotion({ width: 102, height: 100 }, moves(100, 100), 'size'), false);
  /* Over 4096 on a side the browser's picture was shrunk; the motion keeps its own pixels. */
  assert.equal(fitsMotion({ width: 4096, height: 205 }, moves(8000, 400), 'size'), true);
  assert.equal(fitsMotion({ width: 512, height: 768 }, moves(320, 480), 'shape'), true);
  assert.equal(fitsMotion({ width: 512, height: 512 }, moves(320, 480), 'shape'), false);
});

const be32 = (n: number) => [(n >>> 24) & 255, (n >> 16) & 255, (n >> 8) & 255, n & 255];
const png = (...chunks: [string, number][]) => new Uint8Array([0x89, ...ascii('PNG\r\n'), 0x1a, 0x0a,
  ...chunks.flatMap(([type, size]) => [...be32(size), ...ascii(type), ...new Array<number>(Math.min(size, 16) + 4).fill(0)])]);
const webp = (flags: number) => new Uint8Array([...ascii('RIFF'), 0, 0, 0, 1, ...ascii('WEBP'), ...ascii('VP8X'), 10, 0, 0, 0, flags, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
const over = async (bytes: Uint8Array) => {
  const f = file(bytes, 25_000_000);
  return { got: await motionOfFile(f.blob), read: f.read };
};

/* Each is cut off inside its first frame, as a prefix of a longer file is: only the container says it moves. */
test('over 20,000,000 bytes a PNG or WebP says from its container that it moves, however long its first frame', async () => {
  for (const bytes of [png(['IHDR', 13], ['acTL', 8], ['IDAT', 9_000_000]), webp(0x02), webp(0x12)]) {
    const { got, read } = await over(bytes);
    assert.deepEqual(got, { kind: 'held', why: TOO_BIG });
    assert.ok(read.every((n) => n <= 21), `read ${read.join()}`);
  }
});

test('over 20,000,000 bytes a still PNG or WebP stays a still one', async () => {
  for (const bytes of [png(['IHDR', 13], ['IDAT', 9_000_000]), png(['IHDR', 13], ['IDAT', 4], ['acTL', 8]), png(['IHDR', 13]), webp(0x10),
    new Uint8Array([...ascii('RIFF'), 0, 0, 0, 1, ...ascii('WEBPVP8 '), 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0])]) {
    assert.deepEqual((await over(bytes)).got, { kind: 'still' });
  }
});

test('a PNG of endless small chunks is given up on', async () => {
  const chunks = new Array<[string, number]>(5000).fill(['tEXt', 0]);
  const { got, read } = await over(png(['IHDR', 13], ...chunks, ['acTL', 8]));
  assert.deepEqual(got, { kind: 'still' });
  assert.ok(read.length <= 1100, `${read.length} reads`);
});
