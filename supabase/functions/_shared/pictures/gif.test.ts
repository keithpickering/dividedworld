import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decodeGif } from './gif.ts';

const u16 = (n: number) => [n & 255, (n >> 8) & 255];
/** Colors 0 to 3 of a table: red, green, blue, gray. */
const COLORS = [[255, 0, 0], [0, 255, 0], [0, 0, 255], [9, 9, 9]];
const TABLE = COLORS.flat();

/** LZW codes as written: a clear, the pixels, an end. With `hold`, the full table is kept instead of cleared. */
function codes(pixels: ArrayLike<number>, min: number, hold = false): [number, number][] {
  const clear = 1 << min;
  const out: [number, number][] = [];
  const table = new Map<number, number>();
  let size = min + 1;
  let next = clear + 2;
  const emit = (code: number) => out.push([code, size]);
  emit(clear);
  let prefix = pixels[0]!;
  for (let i = 1; i < pixels.length; i++) {
    const key = prefix * 256 + pixels[i]!;
    const found = table.get(key);
    if (found !== undefined) { prefix = found; continue; }
    emit(prefix);
    if (next < 4096) {
      table.set(key, next);
      if (next === 1 << size && size < 12) size++;
      next++;
    } else if (!hold) {
      emit(clear);
      table.clear();
      size = min + 1;
      next = clear + 2;
    }
    prefix = pixels[i]!;
  }
  emit(prefix);
  emit(clear + 1);
  return out;
}

/** The minimum code size, then the codes packed into sub-blocks. */
function data(min: number, written: [number, number][]): number[] {
  const bytes: number[] = [];
  let held = 0;
  let bits = 0;
  for (const [code, size] of written) {
    held |= code << bits;
    bits += size;
    while (bits >= 8) { bytes.push(held & 255); held >>>= 8; bits -= 8; }
  }
  if (bits) bytes.push(held);
  const out = [min];
  for (let at = 0; at < bytes.length; at += 255) {
    const block = bytes.slice(at, at + 255);
    out.push(block.length, ...block);
  }
  return [...out, 0];
}

interface Options { screen?: [number, number]; x?: number; y?: number; min?: number; transparent?: number; flags?: number; before?: number[]; local?: number[]; interlace?: boolean; lzw?: number[] }
function gif(w: number, h: number, pixels: ArrayLike<number>, o: Options = {}): Uint8Array {
  const [sw, sh] = o.screen ?? [w, h];
  const min = o.min ?? 2;
  const control = o.transparent === undefined ? [] : [0x21, 0xf9, 4, o.flags ?? 1, 0, 0, o.transparent, 0];
  const local = o.local ? 0x80 | (Math.log2(o.local.length / 3) - 1) : 0;
  return new Uint8Array([
    ...Buffer.from('GIF89a'), ...u16(sw), ...u16(sh), 0x81, 0, 0, ...TABLE, ...(o.before ?? []), ...control,
    0x2c, ...u16(o.x ?? 0), ...u16(o.y ?? 0), ...u16(w), ...u16(h), local | (o.interlace ? 0x40 : 0), ...(o.local ?? []),
    ...(o.lzw ?? data(min, codes(pixels, min))), 0x3b,
  ]);
}
const CLEAR = [0, 0, 0, 0];
const rgb = (i: number) => [...COLORS[i]!, 255];
/** The decoded picture as a list of pixels. */
function read(bytes: Uint8Array) {
  const picture = decodeGif(bytes);
  assert.ok(picture, 'decoded');
  assert.equal(picture.rgba.length, picture.width * picture.height * 4);
  return Array.from({ length: picture.width * picture.height }, (_, i) => [...picture.rgba.subarray(i * 4, i * 4 + 4)]);
}

test('the global table colors the pixels, and the transparent index is clear', () => {
  const bytes = gif(3, 2, [0, 1, 2, 3, 0, 1], { transparent: 1 });
  assert.equal(decodeGif(bytes)!.width, 3);
  assert.equal(decodeGif(bytes)!.height, 2);
  assert.deepEqual(read(bytes), [rgb(0), CLEAR, rgb(2), rgb(3), rgb(0), CLEAR]);
});

test('a control without the transparency flag, or an extension that is no control, makes nothing clear', () => {
  assert.deepEqual(read(gif(1, 1, [1], { transparent: 1, flags: 0 })), [rgb(1)]);
  assert.deepEqual(read(gif(1, 1, [1], { before: [0x21, 0xfe, 4, 1, 0, 0, 1, 0] })), [rgb(1)]);
});

test('a local table takes the global one\'s place', () => {
  assert.deepEqual(read(gif(2, 1, [0, 1], { local: [1, 2, 3, 4, 5, 6] })), [[1, 2, 3, 255], [4, 5, 6, 255]]);
});

test('an index beyond the table is clear', () => {
  assert.deepEqual(read(gif(2, 1, [1, 3], { local: [1, 2, 3, 4, 5, 6] })), [[4, 5, 6, 255], CLEAR]);
});

test('interlaced rows are put in their places', () => {
  const rows = [0, 1, 2, 3, 0, 1, 2, 3, 0, 1, 2];
  const order = [0, 8, 4, 2, 6, 10, 1, 3, 5, 7, 9];
  assert.deepEqual(read(gif(1, 11, order.map((y) => rows[y]!), { interlace: true })), rows.map(rgb));
});

test('the image sits at its place on its screen', () => {
  const got = read(gif(2, 1, [1, 2], { screen: [4, 3], x: 2, y: 1 }));
  assert.deepEqual(got, [CLEAR, CLEAR, CLEAR, CLEAR, CLEAR, CLEAR, rgb(1), rgb(2), CLEAR, CLEAR, CLEAR, CLEAR]);
});

test('an image that does not lie within its screen is not decoded', () => {
  assert.equal(decodeGif(gif(2, 1, [1, 2], { screen: [4, 3], x: 3 })), null);
  assert.equal(decodeGif(gif(2, 1, [1, 2], { screen: [4, 3], y: 3 })), null);
});

test('a screen of no pixels, or of more than 4,000,000, is not decoded', () => {
  for (const screen of [[0, 5], [5, 0], [2001, 2000]] as [number, number][]) assert.equal(decodeGif(gif(1, 1, [1], { screen })), null, String(screen));
  assert.equal(decodeGif(gif(1, 1, [1], { screen: [2000, 2000] }))!.width, 2000);
});

test('padding and other extensions before the image are passed over', () => {
  assert.deepEqual(read(gif(1, 1, [2], { before: [0, 0, 0x21, 0xfe, 2, 7, 7, 1, 7, 0] })), [rgb(2)]);
});

test('the minimum code size is 1 to 8', () => {
  for (const min of [1, 2, 8]) assert.deepEqual(read(gif(4, 1, [0, 1, 1, 0], { min })), [rgb(0), rgb(1), rgb(1), rgb(0)], `min ${min}`);
  for (const min of [0, 9, 12]) assert.equal(decodeGif(gif(1, 1, [0], { lzw: [min, 1, 0, 0] })), null, `min ${min}`);
});

/** A picture with enough different runs to fill the table of 4096 codes more than once. */
let seed = 1;
const noise = Array.from({ length: 300 * 300 }, () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) >>> 30);

test('a full table is read on, cleared or held', () => {
  for (const hold of [false, true]) {
    const written = codes(noise, 2, hold);
    assert.ok(written.length > 8192, 'the table fills more than once');
    /* As bytes: a difference between lists this long takes gigabytes to describe. */
    const got = decodeGif(gif(300, 300, noise, { lzw: data(2, written) }))!;
    assert.ok(Buffer.from(got.rgba).equals(Buffer.from(noise.flatMap(rgb))), `held ${hold}`);
  }
});

test('long runs, whose codes are used as they are made, come out whole', () => {
  assert.deepEqual(read(gif(50, 10, Array<number>(500).fill(2))), Array<number[]>(500).fill(rgb(2)));
});

test('data that ends early leaves the rest clear', () => {
  const one = [rgb(1), CLEAR, CLEAR, CLEAR];
  /* An end code, an empty sub-block, and a file cut inside a sub-block. */
  assert.deepEqual(read(gif(4, 1, [], { lzw: data(2, [[4, 3], [1, 3], [5, 3]]) })), one);
  assert.deepEqual(read(gif(4, 1, [], { lzw: [2, 1, 0x0c, 0] })), one);
  const whole = gif(4, 1, [], { lzw: [2, 9, 0x0c] });
  assert.deepEqual(read(whole.subarray(0, whole.length - 1)), one);
});

test('a code that cannot be yet is not decoded', () => {
  assert.equal(decodeGif(gif(4, 1, [], { lzw: data(2, [[4, 3], [6, 3]]) })), null);
  assert.equal(decodeGif(gif(4, 1, [], { lzw: data(2, [[4, 3], [1, 3], [7, 3]]) })), null);
});

test('decoding stops once the image is full', () => {
  assert.deepEqual(read(gif(1, 1, [], { lzw: data(2, [[4, 3], [1, 3], [7, 3]]) })), [rgb(1)]);
});

test('a file with no image, or cut anywhere, answers and does not throw', () => {
  assert.equal(decodeGif(new Uint8Array([...gif(1, 1, [0]).subarray(0, 25), 0x3b])), null);
  const good = gif(3, 3, [0, 1, 2, 0, 1, 2, 0, 1, 2], { before: [0x21, 0xfe, 3, 1, 2, 3, 0], transparent: 1 });
  for (let n = 0; n < good.length; n++) assert.doesNotThrow(() => decodeGif(good.subarray(0, n)), `cut to ${n}`);
});
