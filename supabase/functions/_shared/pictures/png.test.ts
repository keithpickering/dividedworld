import { test } from 'node:test';
import assert from 'node:assert/strict';
import zlib from 'node:zlib';
import { decodePng, encodePng } from './png.ts';

const be32 = (n: number) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
const chunk = (type: string, data: ArrayLike<number>) => {
  const body = new Uint8Array([...Buffer.from(type), ...Array.from(data)]);
  return [...be32(data.length), ...body, ...be32(zlib.crc32(body))];
};
interface Options { head?: number[]; before?: number[]; idat?: Uint8Array[] }
/** A PNG whose rows are given with their filter bytes, already filtered. */
function png(w: number, h: number, colorType: number, rows: number[][], o: Options = {}): Uint8Array {
  const idat = o.idat ?? [zlib.deflateSync(new Uint8Array(rows.flat()))];
  return new Uint8Array([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    ...chunk('IHDR', [...be32(w), ...be32(h), ...(o.head ?? [8, colorType, 0, 0, 0])]), ...(o.before ?? []),
    ...idat.flatMap((d) => chunk('IDAT', d)), ...chunk('IEND', []),
  ]);
}
async function pixels(bytes: Uint8Array) {
  const got = await decodePng(bytes);
  assert.ok(got, 'decoded');
  assert.equal(got.rgba.length, got.width * got.height * 4);
  return Array.from({ length: got.width * got.height }, (_, i) => [...got.rgba.subarray(i * 4, i * 4 + 4)]);
}

test('each row filter is undone, from the pixel to the left, above, and above left', async () => {
  /* Two pixels of RGB in each row; every filtered row is all 10s after the first. */
  const rows = [[1, 100, 50, 200, 5, 5, 100], [2, 10, 10, 10, 10, 10, 10], [3, 10, 10, 10, 10, 10, 10], [4, 10, 10, 10, 10, 10, 10], [0, 1, 2, 3, 4, 5, 6]];
  const got = await pixels(png(2, 5, 2, rows));
  assert.deepEqual(got, [
    [100, 50, 200, 255], [105, 55, 44, 255],
    [110, 60, 210, 255], [115, 65, 54, 255],
    [65, 40, 115, 255], [100, 62, 94, 255],
    [75, 50, 125, 255], [110, 72, 104, 255],
    [1, 2, 3, 255], [4, 5, 6, 255],
  ]);
});

test('Paeth picks the left, the one above or the one above left, whichever is nearest', async () => {
  /* Gray: above row is 10, 60, 30, 31; the row below is all Paeth with nothing added after its first. */
  const got = await pixels(png(4, 2, 0, [[0, 10, 60, 30, 31], [4, 40, 0, 0, 0]]));
  assert.deepEqual(got.slice(4).map((p) => p[0]), [50, 60, 30, 31]);
  /* The one above left, when it is nearest; and as near to another as to it, the other goes first. */
  for (const [corner, above, left, want] of [[20, 30, 10, 20], [10, 12, 6, 6], [10, 6, 12, 6]] as const) {
    const near = await pixels(png(2, 2, 0, [[0, corner, above], [4, (left - corner) & 255, 0]]));
    assert.equal(near[3]![0], want);
  }
});

test('each color type becomes RGBA, and tRNS and the palette are read', async () => {
  assert.deepEqual(await pixels(png(2, 1, 0, [[0, 7, 8]])), [[7, 7, 7, 255], [8, 8, 8, 255]]);
  assert.deepEqual(await pixels(png(2, 1, 0, [[0, 7, 8]], { before: chunk('tRNS', [0, 7]) })), [[7, 7, 7, 0], [8, 8, 8, 255]]);
  assert.deepEqual(await pixels(png(3, 1, 2, [[0, 1, 2, 3, 1, 2, 4, 9, 2, 3]], { before: chunk('tRNS', [0, 1, 0, 2, 0, 3]) })), [[1, 2, 3, 0], [1, 2, 4, 255], [9, 2, 3, 255]]);
  assert.deepEqual(await pixels(png(2, 1, 2, [[0, 1, 9, 3, 0, 0, 0]], { before: chunk('tRNS', [0, 1, 0, 2, 0, 3]) })), [[1, 9, 3, 255], [0, 0, 0, 255]]);
  assert.deepEqual(await pixels(png(1, 1, 4, [[0, 7, 100]])), [[7, 7, 7, 100]]);
  assert.deepEqual(await pixels(png(1, 1, 6, [[0, 1, 2, 3, 4]])), [[1, 2, 3, 4]]);
  const palette = [...chunk('PLTE', [1, 2, 3, 4, 5, 6]), ...chunk('tRNS', [128])];
  assert.deepEqual(await pixels(png(3, 1, 3, [[0, 0, 1, 2]], { before: palette })), [[1, 2, 3, 128], [4, 5, 6, 255], [0, 0, 0, 0]]);
});

test('of two palettes, or two tRNS, the first is the one used', async () => {
  assert.deepEqual(await pixels(png(1, 1, 0, [[0, 7]], { before: [...chunk('tRNS', [0, 7]), ...chunk('tRNS', [0, 9])] })), [[7, 7, 7, 0]]);
  assert.deepEqual(await pixels(png(1, 1, 3, [[0, 0]], { before: [...chunk('PLTE', [1, 2, 3]), ...chunk('PLTE', [4, 5, 6])] })), [[1, 2, 3, 255]]);
});

test('the picture may come in several IDATs', async () => {
  const whole = zlib.deflateSync(new Uint8Array([0, 1, 2, 3]));
  assert.deepEqual(await pixels(png(1, 1, 2, [], { idat: [whole.subarray(0, 3), whole.subarray(3)] })), [[1, 2, 3, 255]]);
});

test('what this cannot decode is null', async () => {
  const row = [[0, 1, 2, 3]];
  const cases: [string, Uint8Array][] = [
    ['16 bits', png(1, 1, 2, row, { head: [16, 2, 0, 0, 0] })],
    ['color type 5', png(1, 1, 5, row)],
    ['a compression method', png(1, 1, 2, row, { head: [8, 2, 1, 0, 0] })],
    ['a filter method', png(1, 1, 2, row, { head: [8, 2, 0, 1, 0] })],
    ['interlaced', png(1, 1, 2, row, { head: [8, 2, 0, 0, 1] })],
    ['no palette', png(1, 1, 3, [[0, 0]])],
    ['a row filter of 5', png(1, 1, 2, [[5, 1, 2, 3]])],
    ['too few bytes', png(1, 2, 2, row)],
    ['no zlib', png(1, 1, 2, [], { idat: [new Uint8Array([1, 2, 3, 4, 5])] })],
    ['no width', png(0, 1, 2, row)],
    ['no height', png(1, 0, 2, row)],
    ['over 4,000,000 pixels', png(2001, 2000, 0, [], { idat: [zlib.deflateSync(new Uint8Array(2002 * 2000))] })],
    ['no header', new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...chunk('IEND', [])])],
  ];
  for (const [what, bytes] of cases) assert.equal(await decodePng(bytes), null, what);
});

test('a PNG cut anywhere answers and does not throw', async () => {
  const good = png(2, 2, 6, [[0, 1, 2, 3, 4, 5, 6, 7, 8], [1, 1, 2, 3, 4, 5, 6, 7, 8]]);
  for (let n = 0; n < good.length; n++) await decodePng(good.subarray(0, n));
});

test('a bomb is inflated no further than the picture needs', async () => {
  /* 64 MB of zeros, then bytes that are no deflate: a reader that went on to them would fail. */
  const packed = zlib.deflateSync(new Uint8Array(64 * 2 ** 20), { finishFlush: zlib.constants.Z_SYNC_FLUSH });
  const broken = Buffer.concat([packed, Buffer.alloc(8192, 0xff)]);
  assert.deepEqual(await pixels(png(1, 1, 2, [], { idat: [broken] })), [[0, 0, 0, 255]]);
  /* Time for a rejection left over from cancelling to show itself. */
  await new Promise((done) => setTimeout(done, 50));
});

test('the data is inflated a small slice at a time, since Deno inflates the whole of what it is given at once', async (t) => {
  const real = globalThis.DecompressionStream;
  const given: number[] = [];
  globalThis.DecompressionStream = class {
    constructor(kind: 'deflate') {
      const { readable, writable } = new real(kind);
      const measure = new TransformStream<Uint8Array, Uint8Array>({ transform(part, c) { given.push(part.length); c.enqueue(part); } });
      void measure.readable.pipeTo(writable as WritableStream<Uint8Array>).catch(() => {});
      return { readable, writable: measure.writable };
    }
  } as unknown as typeof DecompressionStream;
  t.after(() => { globalThis.DecompressionStream = real; });
  const packed = zlib.deflateSync(new Uint8Array(64 * 2 ** 20));
  assert.deepEqual(await pixels(png(1, 1, 2, [], { idat: [packed] })), [[0, 0, 0, 255]]);
  assert.ok(Math.max(...given) <= 64, String(given));
  const large = zlib.deflateSync(new Uint8Array(1200 * 3601).map((_, i) => (i % 3601 ? Math.imul(i, 2654435761) >>> 24 : 0)));
  assert.ok(await decodePng(png(1200, 1200, 2, [], { idat: [large] })));
  assert.equal(Math.max(...given), 4096);
});

test('a canvas is written as an RGB PNG, each pixel a block', async () => {
  const canvas = new Uint8Array([1, 2, 3, 255, 4, 5, 6, 255, 7, 8, 9, 255, 10, 11, 12, 255]);
  const out = await encodePng(canvas, 2, 2, 3);
  const view = new DataView(out.buffer, out.byteOffset);
  assert.deepEqual([view.getUint32(16), view.getUint32(20), out[24], out[25]], [6, 6, 8, 2]);
  const raw = zlib.inflateSync(out.subarray(41, 41 + view.getUint32(33)));
  const row = (a: number, b: number) => [0, ...[a, a, a, b, b, b].flatMap((v) => [v, v + 1, v + 2])];
  const same = [2, ...Array<number>(18).fill(0)];
  /* The length first: the difference between two long lists takes gigabytes to describe. */
  assert.equal(raw.length, 6 * 19);
  assert.deepEqual([...raw], [...row(1, 4), ...same, ...same, ...row(7, 10), ...same, ...same]);
});

test('a canvas of many rows comes back as it went in', async () => {
  const canvas = new Uint8Array(300 * 400 * 4).map((_, i) => (i % 4 === 3 ? 255 : Math.imul(i, 2654435761) >>> 24));
  for (const by of [1, 2]) {
    const got = await decodePng(await encodePng(canvas, 300, 400, by));
    assert.deepEqual([got!.width, got!.height], [300 * by, 400 * by]);
    const back = new Uint8Array(canvas.length);
    for (let y = 0; y < 400; y++) for (let x = 0; x < 300; x++) back.set(got!.rgba.subarray((y * by * 300 * by + x * by) * 4, (y * by * 300 * by + x * by) * 4 + 4), (y * 300 + x) * 4);
    assert.ok(Buffer.from(back).equals(Buffer.from(canvas)), `by ${by}`);
  }
});

test('a picture is refused once its whole file passes the most it may be, and one of just that size is not', async () => {
  const canvas = new Uint8Array(64 * 64 * 4).map((_, i) => (i * i * 31) >> 3);
  const whole = (await encodePng(canvas, 64, 64, 1)).length;
  assert.equal((await encodePng(canvas, 64, 64, 1, whole)).length, whole);
  await assert.rejects(encodePng(canvas, 64, 64, 1, whole - 1), RangeError);
});
