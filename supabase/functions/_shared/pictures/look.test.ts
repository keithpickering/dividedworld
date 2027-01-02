/** What look.acceptance.test.ts leaves out. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import zlib from 'node:zlib';
import { LOOK, SENT, lookAt, type Look } from './look.ts';
import { OPEN } from './open.ts';
import { peakOf } from './peak-test-kit.ts';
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
/** Compared as bytes: a difference between long lists takes gigabytes to describe. */
function asItIs(look: Look, bytes: Uint8Array, type: string) {
  assert.deepEqual([look.pictures.map((p) => p.type), look.moving, look.decoded], [[type], null, 0]);
  assert.ok(Buffer.from(look.pictures[0]!.bytes).equals(Buffer.from(bytes)), type);
}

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
  /* 2000 by 2000 frames, each with no data but its end, on a canvas of one pixel: twelve come within 50,000,000. */
  const one = gif(1, 1, []);
  const image = [0x21, 0xf9, 4, 4, 10, 0, 0, 0, 0x2c, 0, 0, 0, 0, ...u16(2000), ...u16(2000), 0, 2, 1, 0x2c, 0];
  const bytes = new Uint8Array([...one.subarray(0, -1), ...Array.from({ length: 14 }, () => image).flat(), 0x3b]);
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

/** A moving WebP of lossless frames, each from the canvas's corner and with `more` bytes of data. */
function movingWebp(width: number, height: number, frames: readonly (readonly [number, number])[], more = 0) {
  const le = (n: number, k: number) => Buffer.from(Array.from({ length: k }, (_, i) => Math.floor(n / 256 ** i) & 255));
  const part = (name: string, ...of: Buffer[]) => {
    const data = Buffer.concat(of);
    return Buffer.concat([Buffer.from(name), le(data.length, 4), data, Buffer.alloc(data.length % 2)]);
  };
  const body = Buffer.concat([Buffer.from('WEBP'), part('VP8X', le(2, 4), le(width - 1, 3), le(height - 1, 3)), ...frames.map(([w, h]) => (
    part('ANMF', le(0, 6), le(w - 1, 3), le(h - 1, 3), le(100, 3), le(0, 1), part('VP8L', le(0x2f, 1), le((w - 1) | ((h - 1) << 14), 4), Buffer.alloc(more)))))]);
  return new Uint8Array(Buffer.concat([Buffer.from('RIFF'), le(body.length, 4), body]));
}

test('a frame of a WebP as wide as the canvas and not as tall, or as tall and not as wide, is not the whole picture', async () => {
  const look = await lookAt(movingWebp(8, 8, [[8, 8], [8, 4], [4, 8], [8, 8]]), 'image/webp');
  assert.deepEqual(look.moving, { frames: 2, ms: 400 });
});

test('only the frames sent are written out, since writing one costs the most', async () => {
  const look = await lookAt(gif(2, 2, Array<Frame>(24).fill({ w: 2, h: 2, color: 1 })), 'image/gif');
  assert.equal(look.pictures.length, 8);
  /* 24 frames of four pixels, and the eight pictures of 760 by 760. */
  assert.equal(look.work, 24 * 4 + 8 * 760 * 760 + 3 * bytesOf(look));
});

test('a moving WebP on a canvas over 4,000,000 pixels is sent as it is', async () => {
  const bytes = movingWebp(2001, 2000, [[2001, 2000], [2001, 2000]]);
  asItIs(await lookAt(bytes, 'image/webp'), bytes, 'image/webp');
});

test('a picture a pixel wide and millions tall takes no more memory for its rows', async () => {
  /* Two frames of 1 by 3,000,000; it is 800 MB or more where something is made for each row. */
  const [w, h] = [1, 3_000_000];
  const data = [...zlib.deflateSync(new Uint8Array(h * 5))];
  const control = (seq: number, dispose: number) => chunk('fcTL', [...be32(seq), ...be32(w), ...be32(h), ...be32(0), ...be32(0), 0, 10, 0, 100, dispose, 1]);
  const bytes = new Uint8Array([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...chunk('IHDR', [...be32(w), ...be32(h), 8, 6, 0, 0, 0]), ...chunk('acTL', [...be32(2), ...be32(0)]),
    ...control(0, 1), ...chunk('IDAT', data), ...control(1, 2), ...chunk('fdAT', [...be32(2), ...data]), ...chunk('IEND', []),
  ]);
  const { said, megabytes } = peakOf('./look.ts', "const look = await it.lookAt(input, 'image/png'); say([look.decoded, look.pictures.length]);", bytes);
  assert.deepEqual(said, [6_000_000, 2]);
  assert.ok(megabytes < 400, `${megabytes} MB`);
});

test('a JPEG or a WebP is never read as a PNG, whatever it holds', async () => {
  const bytes = apng(2, 2, [{ rgba: [255, 0, 0, 255], over: false }]);
  bytes.set([0xff, 0xd8, 0xff]);
  for (const type of ['image/jpeg', 'image/webp']) asItIs(await lookAt(bytes, type), bytes, type);
});

test('a PNG whose header is not its first chunk is sent as it is, and never enlarged by a size that is not its own', async () => {
  /* Read at the header's place, the first chunk says all a header does, of a picture 1 by 1, and the one that follows is 20 by 20. */
  const bytes = new Uint8Array([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...chunk('aaAa', [...be32(1), ...be32(1), 8, 0, 0, 0, 0]), ...chunk('IHDR', [...be32(20), ...be32(20), 8, 0, 0, 0, 0]),
    ...chunk('IDAT', [...zlib.deflateSync(new Uint8Array(21 * 20))]), ...chunk('IEND', []),
  ]);
  asItIs(await lookAt(bytes, 'image/png'), bytes, 'image/png');
});

test('a file that is mostly empty chunks costs little more memory than its bytes', () => {
  const head = (moves: boolean) => [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...chunk('IHDR', [...be32(1), ...be32(1), 8, 6, 0, 0, 0]), ...(moves ? chunk('acTL', [...be32(2), ...be32(0)]) : [])];
  const data = [...zlib.deflateSync(new Uint8Array(5))];
  const control = (seq: number) => chunk('fcTL', [...be32(seq), ...be32(1), ...be32(1), ...be32(0), ...be32(0), 0, 10, 0, 100, 0, 0]);
  const files: [string, number[], (i: number) => string, number, number[]][] = [
    ['of many types', head(false), (i) => String.fromCharCode(97 + (i % 26), 97 + (Math.floor(i / 26) % 26), 65 + (Math.floor(i / 676) % 26), 97 + Math.floor(i / 17_576)), 0, chunk('IDAT', data)],
    ['of picture data', [...head(false), ...chunk('IDAT', data)], () => 'IDAT', 0, []],
    ['of a frame\'s data', [...head(true), ...control(0), ...chunk('IDAT', data), ...control(1)], () => 'fdAT', 4, chunk('fdAT', [...be32(2), ...data])],
  ];
  for (const [what, before, name, size, after] of files) {
    const many = Buffer.alloc(8_200_000 - (8_200_000 % (12 + size)));
    for (let at = 0, i = 0; at < many.length; at += 12 + size, i++) {
      many.writeUInt32BE(size, at);
      many.write(name(i), at + 4, 'latin1');
    }
    const bytes = new Uint8Array(Buffer.concat([Buffer.from(before), many, Buffer.from(after), Buffer.from(chunk('IEND', []))]));
    const { said, megabytes } = peakOf('./look.ts', "const look = await it.lookAt(input, 'image/png'); say(look.pictures.length);", bytes);
    assert.equal(said, what === 'of a frame\'s data' ? 2 : 1, what);
    assert.ok(megabytes < 200, `${what}: ${megabytes} MB`);
  }
});

/** An APNG of `count` frames that share their data: colors that vary, mostly half see-through, each row filtered the slowest way. */
function busyApng(side: number, count: number): Uint8Array {
  const raw = new Uint8Array((side * 4 + 1) * side);
  for (let y = 0, at = 0; y < side; y++) {
    raw[at++] = 4;
    for (let x = 0; x < side; x++) {
      raw[at++] = (x * y) % 9 ? 0 : x & 3;
      raw[at++] = 0;
      raw[at++] = (x * y) % 7 ? 0 : 1;
      raw[at++] = (x + y) % 40 ? 0 : 1;
    }
  }
  const data = zlib.deflateSync(raw);
  const part = (type: string, ...of: (Uint8Array | number[])[]) => {
    const body = Buffer.concat([Buffer.from(type), ...of.map((o) => Buffer.from(o))]);
    return Buffer.concat([Buffer.from(be32(body.length - 4)), body, Buffer.from(be32(zlib.crc32(body)))]);
  };
  const frames = Array.from({ length: count }, (_, i) => [
    part('fcTL', be32(i ? i * 2 - 1 : 0), be32(side), be32(side), be32(0), be32(0), [0, 10, 0, 100, 0, 1]),
    i ? part('fdAT', be32(i * 2), data) : part('IDAT', data),
  ]).flat();
  return new Uint8Array(Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), part('IHDR', be32(side), be32(side), [8, 6, 0, 0, 0]), part('acTL', be32(count), be32(0)), ...frames, part('IEND'),
  ]));
}

/** A GIF whose first frame is noise in so many colors, and whose others each change one pixel. In 256 colors it hardly packs; in 4 the packing is slowest. */
function noisyGif(side: number, count: number, shades = 256): Uint8Array {
  const packed: number[] = [];
  let held = 0;
  let bits = 0;
  const emit = (code: number) => {
    held |= code << bits;
    bits += 9;
    while (bits >= 8) { packed.push(held & 255); held >>>= 8; bits -= 8; }
  };
  for (let i = 0, n = 1; i < side * side; i++) {
    if (i % 250 === 0) emit(256);
    n = (n * 48_271) % 2_147_483_647;
    emit((n >> 8) % shades);
  }
  emit(257);
  packed.push(held & 255);
  const blocks = Array.from({ length: Math.ceil(packed.length / 255) }, (_, i) => packed.slice(i * 255, i * 255 + 255)).map((b) => Buffer.from([b.length, ...b]));
  const image = (w: number, h: number) => [0x21, 0xf9, 4, 4, 10, 0, 0, 0, 0x2c, 0, 0, 0, 0, ...u16(w), ...u16(h), 0];
  const one = Buffer.from([...image(1, 1), ...lzw(1, 1, 1)]);
  const colors = Array.from({ length: 256 }, (_, i) => [(i * 97) & 255, (i * 57) & 255, (i * 31) & 255]).flat();
  return new Uint8Array(Buffer.concat([
    Buffer.from([...ascii('GIF89a'), ...u16(side), ...u16(side), 0xf7, 0, 0, ...colors, ...image(side, side), 8]), ...blocks, Buffer.from([0]),
    ...Array.from({ length: count - 1 }, () => one), Buffer.from([0x3b]),
  ]));
}
/** A GIF of full frames that pack well: after its first colors, each code stands for a run one longer than the last. */
function runGif(side: number, count: number): Uint8Array {
  const packed: number[] = [];
  let held = 0;
  let bits = 0;
  let size = 3;
  const emit = (code: number) => {
    held |= code << bits;
    bits += size;
    while (bits >= 8) { packed.push(held & 255); held >>>= 8; bits -= 8; }
  };
  emit(4);
  for (let left = side * side, run = 1, next = 5; left > 0; left -= run++, next++) {
    emit(run === 1 ? 1 : Math.min(run, left) + 4);
    if (next === 1 << size && size < 12) size++;
  }
  emit(5);
  packed.push(held & 255);
  const blocks = Array.from({ length: Math.ceil(packed.length / 255) }, (_, i) => packed.slice(i * 255, i * 255 + 255)).flatMap((b) => [b.length, ...b]);
  const one = Buffer.from([0x21, 0xf9, 4, 4, 10, 0, 0, 0, 0x2c, 0, 0, 0, 0, ...u16(side), ...u16(side), 0, 2, ...blocks, 0]);
  return new Uint8Array(Buffer.concat([gif(side, side, []).subarray(0, -1), ...Array.from({ length: count }, () => one), Buffer.from([0x3b])]));
}
/** A GIF of full frames of noise in four strong colors, which is the slowest to pack; `after` is what becomes of each once shown. */
function strongGif(side: number, count: number, after: 1 | 3): Uint8Array {
  const image = (seed: number) => {
    const packed = new Uint8Array(Math.ceil((side * side * 1.5 + 1) * 3 / 8) + 1);
    let held = 0;
    let bits = 0;
    let size = 0;
    const emit = (code: number) => {
      held |= code << bits;
      bits += 3;
      while (bits >= 8) { packed[size++] = held & 255; held >>>= 8; bits -= 8; }
    };
    for (let i = 0, n = seed; i < side * side; i++) {
      if (i % 2 === 0) emit(4);
      n = (n * 48_271) % 2_147_483_647;
      emit((n >> 8) % 4);
    }
    emit(5);
    packed[size++] = held & 255;
    const blocks: Uint8Array[] = [];
    for (let at = 0; at < size; at += 255) blocks.push(new Uint8Array([Math.min(255, size - at)]), packed.subarray(at, Math.min(at + 255, size)));
    return Buffer.concat(blocks);
  };
  const frame = (w: number, data: Uint8Array) => Buffer.concat([Buffer.from([0x21, 0xf9, 4, after << 2, 10, 0, 0, 0, 0x2c, 0, 0, 0, 0, ...u16(w), ...u16(w), 0, 2]), data, Buffer.from([0])]);
  const one = frame(1, new Uint8Array([2, 0x44, 1]));
  /* As many whole frames as the file has room for. */
  const whole = frame(side, image(7));
  const full = Math.min(count, Math.floor((OPEN.bytes - 20_000) / whole.length));
  return new Uint8Array(Buffer.concat([gif(side, side, []).subarray(0, -1), ...Array.from({ length: count }, (_, i) => (i < full ? whole : one)), Buffer.from([0x3b])]));
}
/** A small PNG whose data is nothing but the headers of compressed blocks that hold nothing, which cost the most to read and never fill a picture. */
function hollowPng(size: number): Uint8Array {
  const bits: number[] = [];
  const low = (value: number, n: number) => { for (let i = 0; i < n; i++) bits.push((value >> i) & 1); };
  const code = (value: number, n: number) => { for (let i = n - 1; i >= 0; i--) bits.push((value >> i) & 1); };
  /* One block: its own codes, 256 zeros in two runs, a length for its end and its one distance, then its end. */
  const lengths: Record<number, number> = { 18: 1, 0: 2, 1: 2 };
  low(0, 1); low(2, 2); low(0, 5); low(0, 5); low(14, 4);
  for (const symbol of [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1]) low(lengths[symbol] ?? 0, 3);
  code(0, 1); low(127, 7); code(0, 1); low(107, 7); code(3, 2); code(2, 2); code(0, 1);
  /* Eight of them end on a whole byte. */
  const eight = new Uint8Array(bits.length);
  for (let i = 0; i < bits.length * 8; i++) eight[i >> 3] = eight[i >> 3]! | (bits[i % bits.length]! << (i & 7));
  const data = Buffer.concat([Buffer.from('IDAT'), Buffer.from([0x78, 0x9c]), Buffer.alloc(Math.floor(size / eight.length) * eight.length, eight)]);
  return new Uint8Array(Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...chunk('IHDR', [...be32(1), ...be32(1), 8, 0, 0, 0, 0])]),
    Buffer.from(be32(data.length - 4)), data, Buffer.from(be32(zlib.crc32(data))), Buffer.from(chunk('IEND', [])),
  ]));
}
const bytesOf = (look: Look) => look.pictures.reduce((sum, p) => sum + p.bytes.length, 0);

test('the files that cost the most are looked at inside the 2 seconds of processor time a function has', () => {
  /* Before PNG's pixels were counted for more, the first took over 4 seconds; before what is sent was bounded, the last took nearly as long. */
  const files: [string, Uint8Array, string][] = [
    ['an ordinary APNG, partly see-through', busyApng(380, 346), 'image/png'],
    ['a large one', busyApng(1700, 12), 'image/png'],
    ['a GIF of as many pixels', runGif(1000, 50), 'image/gif'],
    ['a large GIF', runGif(2000, 12), 'image/gif'],
    ['a GIF whose picture hardly packs', noisyGif(2000, 12), 'image/gif'],
    ['a smaller one', noisyGif(1000, 50), 'image/gif'],
    ['one slow to pack', noisyGif(2000, 12, 4), 'image/gif'],
    ['the slowest to pack', strongGif(2000, 12, 1), 'image/gif'],
  ];
  for (const [what, bytes, type] of files) {
    assert.ok(bytes.length <= OPEN.bytes, `${what}: a file that would be opened`);
    const { seconds } = peakOf('./look.ts', `await it.lookAt(input, '${type}'); say(0);`, bytes);
    assert.ok(seconds < 2, `${what}: ${seconds} s`);
  }
});

test('a PNG\'s packed bytes count, even where they unpack to nothing, and one that costs more than is left is not unpacked', async () => {
  const bytes = hollowPng(1_000_000);
  const look = await lookAt(bytes, 'image/png');
  asItIs(look, bytes, 'image/png');
  assert.equal(look.work, bytes.length * 7 + 12_000);
  const none = await lookAt(bytes, 'image/png', bytes.length * 7 + 11_999);
  asItIs(none, bytes, 'image/png');
  assert.equal(none.work, 0);
  assert.equal((await lookAt(hollowPng(8_000_000), 'image/png')).work, 0);
});

test('frames that take back what they drew take no more memory than those that stay', () => {
  const bytes = strongGif(2000, 12, 3);
  const { said, megabytes } = peakOf('./look.ts', "const look = await it.lookAt(input, 'image/gif'); say(look.decoded);", bytes);
  assert.equal(said, 48_000_000);
  assert.ok(megabytes < 210, `${megabytes} MB`);
});

test('a PNG\'s pixel counts for eight of a GIF\'s, and each of its frames for 12,000 more', async () => {
  const look = await lookAt(busyApng(380, 80), 'image/png');
  const each = 380 * 380 * 8 + 12_000;
  const shown = Math.floor(LOOK.decoded / each);
  assert.equal(shown, 42);
  assert.equal(look.decoded, shown * 380 * 380);
  assert.deepEqual(look.moving, { frames: 8, ms: shown * 100 });
  assert.ok(look.work >= shown * each && look.work < LOOK.decoded * 1.5, `${look.work}`);
});

test('what it may do can be less, and a film of which only one frame could be shown is sent as it is', async () => {
  const bytes = gif(10, 10, Array<Frame>(20).fill({ w: 10, h: 10, color: 1 }));
  const look = await lookAt(bytes, 'image/gif', 1250);
  assert.equal(look.decoded, 1200);
  assert.equal(look.moving?.ms, 1200);
  assert.deepEqual((await lookAt(bytes, 'image/gif', 200)).moving, { frames: 2, ms: 200 });
  const none = await lookAt(bytes, 'image/gif', 199);
  asItIs(none, bytes, 'image/gif');
  assert.equal(none.work, 0);
});

test('work counts the frames decoded before one that is broken, and the pictures written', async () => {
  const bad = gif(40, 40, [...Array<Frame>(5).fill({ w: 40, h: 40, color: 0, cs: 2 }), { w: 40, h: 40, color: 0, min: 9 }]);
  const look = await lookAt(bad, 'image/gif');
  asItIs(look, bad, 'image/gif');
  /* Six frames, and five pictures of 760 by 760. */
  assert.ok(look.work >= 6 * 1600 + 5 * 760 * 760, `${look.work}`);
  assert.ok(look.work < 6 * 1600 + 5 * 760 * 760 + 5 * 3 * 5000, `${look.work}`);
  const small = await lookAt(gif(8, 8, [{ w: 8, h: 8, color: 0 }]), 'image/gif');
  assert.ok(small.work >= 64 + 296 * 296 && small.work < 64 + 296 * 296 + 3000, `${small.work}`);
  assert.equal((await lookAt(new Uint8Array(0), 'image/jpeg')).work, 0);
});

test('of a large canvas fewer are written, still evenly spaced, so that no more than 8,000,000 pixels are', async () => {
  for (const [side, pictures] of [[1000, 8], [1001, 4], [1414, 4], [1415, 2], [2000, 2]] as const) {
    const look = await lookAt(runGif(side, 8), 'image/gif');
    assert.deepEqual(look.moving, { frames: pictures, ms: 800 }, `${side}`);
  }
});

test('pictures that come to more than can be sent are thinned to half as many, still evenly spaced', async () => {
  /* Each is about 3,400,000 bytes, so two can be sent: the first, and the one shown half way. */
  const look = await lookAt(noisyGif(1100, 16), 'image/gif');
  assert.deepEqual(look.moving, { frames: 2, ms: 1600 });
  assert.equal(look.pictures.length, 2);
  assert.ok(bytesOf(look) <= SENT && bytesOf(look) > SENT / 2, `${bytesOf(look)}`);
  const four = await lookAt(noisyGif(760, 16), 'image/gif');
  assert.deepEqual(four.moving, { frames: 4, ms: 1600 });
  assert.ok(bytesOf(four) <= SENT, `${bytesOf(four)}`);
});

test('a film of which one picture is more than can be sent is sent as it is, and no more is written', async () => {
  const bytes = noisyGif(2000, 12);
  const look = await lookAt(bytes, 'image/gif');
  asItIs(look, bytes, 'image/gif');
  /* One frame decoded, and written until it came to too much. */
  assert.equal(look.work, 2 * 4_000_000 + 3 * SENT);
});

test('a film of which no two pictures can be sent together is sent as it is, not as one picture that stands for it', async () => {
  /* Each is about 4,300,000 bytes. */
  const bytes = noisyGif(1300, 16);
  asItIs(await lookAt(bytes, 'image/gif'), bytes, 'image/gif');
});

test('a moving WebP\'s frames are thinned the same way', async () => {
  const heavy = (each: number, count: number) => {
    const bytes = movingWebp(8, 8, Array<readonly [number, number]>(count).fill([8, 8]), each);
    return lookAt(bytes, 'image/webp').then((look) => ({ look, bytes }));
  };
  assert.equal((await heavy(900_000, 8)).look.pictures.length, 8);
  const { look } = await heavy(1_000_000, 8);
  assert.deepEqual(look.moving, { frames: 4, ms: 800 });
  assert.ok(bytesOf(look) <= SENT);
  for (const each of [4_000_000, 8_000_000]) {
    const { look: none, bytes } = await heavy(each, 2);
    asItIs(none, bytes, 'image/webp');
  }
});
