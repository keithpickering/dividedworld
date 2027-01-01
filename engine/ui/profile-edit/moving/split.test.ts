/** What the acceptance tests leave open in splitting: odd but real files, and files built to cost. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { splitMoving, type Split } from './split.ts';
import { planMotion } from './motion.ts';

const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0));
const u16 = (n: number) => [n & 255, (n >> 8) & 255];
const u24 = (n: number) => [...u16(n), (n >> 16) & 255];
const u32 = (n: number) => [...u24(n), (n >>> 24) & 255];
const be32 = (n: number) => [(n >>> 24) & 255, (n >> 16) & 255, (n >> 8) & 255, n & 255];
const text = (b: Uint8Array) => String.fromCharCode(...b);
const moves = (bytes: number[]) => {
  const split = splitMoving(new Uint8Array(bytes));
  assert.equal(split.kind, 'moves');
  return split as Extract<Split, { kind: 'moves' }>;
};
const kind = (bytes: number[]) => splitMoving(new Uint8Array(bytes)).kind;

const head = (w: number, h: number) => [...ascii('GIF89a'), ...u16(w), ...u16(h), 0x80, 0, 0, 0, 0, 0, 255, 255, 255];
const gce = (delay: number) => [0x21, 0xf9, 4, 0, ...u16(delay), 0, 0];
const image = (w = 1, h = 1, x = 0, y = 0) => [0x2c, ...u16(x), ...u16(y), ...u16(w), ...u16(h), 0, 2, 2, 0x44, 0x01, 0];
const comment = [0x21, 0xfe, 2, 1, 2, 0];
const plainText = [0x21, 0x01, 12, ...Array<number>(12).fill(0), 1, 65, 0];
const gif = (...blocks: number[][]) => [...head(4, 4), ...blocks.flat(), 0x3b];

test('a graphic control lasts past a comment, is spent by a plain text, and without one a frame is 100 ms', () => {
  const split = moves(gif(gce(5), comment, image(), gce(5), plainText, image(), image()));
  assert.deepEqual(split.frames.map((f) => f.ms), [50, 100, 100]);
  assert.equal(split.frames[1]!.file.includes(0xf9), false);
});

test('padding between blocks is skipped, and unknown bytes end the reading as a browser does', () => {
  assert.equal(moves(gif(image(), [0, 0], image())).frames.length, 2);
  assert.equal(moves([...head(4, 4), ...image(), ...image(), 0x99, 0x99]).frames.length, 2);
});

test('without its closing byte a GIF moves unless something was still on the way', () => {
  assert.equal(moves([...head(4, 4), ...image(), ...image(), ...comment]).frames.length, 2);
  assert.equal(kind([...head(4, 4), ...image(), ...image(), ...gce(5)]), 'broken');
  assert.equal(kind([...head(4, 4), ...image(), ...image(), 0x21]), 'broken');
  assert.equal(kind([...head(4, 4), ...image(), ...image(), ...comment.slice(0, 4)]), 'broken');
  assert.equal(kind([...head(4, 4), ...image(), ...image().slice(0, 5)]), 'broken');
  assert.equal(kind([...head(4, 4), ...image().slice(0, 5)]), 'still');
});

test('a GIF frame past the screen is kept to be clipped, unless it is bigger than any picture may be', () => {
  assert.equal(moves(gif(image(), image(9, 9, 2, 2))).frames[1]!.width, 9);
  assert.equal(moves(gif(image(), image(2000, 2000))).frames.length, 2);
  assert.equal(kind(gif(image(), image(2001, 2000))), 'broken');
});

test('thousands of frames stop at one more than could ever be kept moving', () => {
  const split = moves([...head(4, 4), ...Array.from({ length: 5000 }, () => [...gce(2), ...image()]).flat(), 0x3b]);
  assert.equal(split.frames.length, 3001);
  assert.equal(planMotion(100_000, split).kind, 'held');
});

const chunk = (type: string, data: number[]) => [...be32(data.length), ...ascii(type), ...data, 0, 0, 0, 0];
const ihdr = (w: number, h: number) => chunk('IHDR', [...be32(w), ...be32(h), 8, 3, 0, 0, 0]);
const fctl = (w: number, h: number, x = 0, num = 1, den = 10) => chunk('fcTL', [...be32(0), ...be32(w), ...be32(h), ...be32(x), ...be32(0), 0, num, den >> 8, den & 255, 0, 0]);
const idat = chunk('IDAT', [1, 2]);
const fdat = (...data: number[]) => chunk('fdAT', [0, 0, 0, 1, ...data]);
const png = (...chunks: number[][]) => [0x89, ...ascii('PNG\r\n\x1a\n'), ...chunks.flat()];
const acTL = chunk('acTL', [...be32(2), ...be32(0)]);
const end = chunk('IEND', []);
const apng = (...middle: number[][]) => png(ihdr(4, 4), acTL, ...middle, end);

test('an APNG frame gathers its split data, and keeps no color space, text or second palette', () => {
  const split = moves(apng(
    chunk('sRGB', [0]), chunk('iCCP', [1]), chunk('PLTE', [1, 2, 3]), chunk('PLTE', [4, 5, 6]), chunk('PLTE', Array<number>(900).fill(7)),
    fctl(4, 4), idat, fctl(4, 4), fdat(3), fdat(4, 5), chunk('tEXt', [9]), fdat(6),
  ));
  const file = text(split.frames[1]!.file);
  assert.equal(split.frames[1]!.file.length, 8 + 25 + 15 + 16 + 12);
  assert.ok(file.includes(`IDAT${text(new Uint8Array([3, 4, 5, 6]))}`));
  assert.ok(file.includes(`PLTE${text(new Uint8Array([1, 2, 3]))}`));
  /* One longer than a palette can be is not copied into every frame. */
  assert.equal(moves(apng(chunk('PLTE', Array<number>(771).fill(7)), fctl(4, 4), idat, fctl(4, 4), fdat(3))).frames[0]!.file.includes(7), false);
});

test('an APNG without its end, with a frame outside its canvas or with no data is broken; one whose acTL is late is still', () => {
  const two = [fctl(4, 4), idat, fctl(4, 4), fdat(3)];
  assert.equal(moves(apng(...two)).frames.length, 2);
  assert.equal(kind(png(ihdr(4, 4), acTL, ...two)), 'broken');
  assert.equal(kind(apng(fctl(4, 4), idat, fctl(4, 4, 1), fdat(3))), 'broken');
  assert.equal(kind(apng(fctl(4, 4), idat, fctl(4, 5), fdat(3))), 'broken');
  assert.equal(kind(apng(fctl(4, 4), idat, fctl(4, 4))), 'broken');
  assert.equal(kind(apng(fctl(4, 4), idat, chunk('fcTL', [1]), fdat(3))), 'broken');
  assert.equal(kind(png(ihdr(4, 4), idat, acTL, ...two, end)), 'still');
});

test('an APNG delay rounds before it is judged short', () => {
  const split = moves(apng(fctl(4, 4, 0, 39, 2000), idat, fctl(4, 4, 0, 37, 2000), fdat(3)));
  assert.deepEqual(split.frames.map((f) => f.ms), [20, 100]);
});

const riffChunk = (k: string, data: number[]) => [...ascii(k), ...u32(data.length), ...data, ...(data.length % 2 ? [0] : [])];
const riff = (...chunks: number[][]) => [...ascii('RIFF'), ...u32(chunks.flat().length + 4), ...ascii('WEBP'), ...chunks.flat()];
const vp8x = riffChunk('VP8X', [2, 0, 0, 0, ...u24(3), ...u24(3)]);
const anmf = (parts: number[], x = 0, y = 0) => riffChunk('ANMF', [...u24(x), ...u24(y), ...u24(3), ...u24(3), ...u24(100), 0, ...parts]);
const lossless = (w: number, h: number) => riffChunk('VP8L', [0x2f, ...u32((w - 1) | ((h - 1) << 14))]);
const vp8l = lossless(4, 4);
const alph = riffChunk('ALPH', [5]);

test('a WebP frame drops an alpha part beside a lossless picture and keeps an odd part padded', () => {
  const file = moves(riff(vp8x, anmf([...alph, ...vp8l]), anmf(vp8l))).frames[0]!.file;
  assert.deepEqual([...file], riff(vp8l));
});

test('a WebP frame outside its canvas, with no picture or with a part running past it is broken', () => {
  assert.equal(kind(riff(vp8x, anmf(vp8l), anmf(vp8l))), 'moves');
  assert.equal(kind([...riff(vp8x, anmf(vp8l), anmf(vp8l)), 1, 2, 3]), 'moves');
  assert.equal(kind(riff(vp8x, anmf(vp8l), anmf(vp8l, 1))), 'broken');
  assert.equal(kind(riff(vp8x, anmf(vp8l), anmf(vp8l, 0, 1))), 'broken');
  assert.equal(kind(riff(vp8x, anmf(vp8l), anmf(alph))), 'broken');
  assert.equal(kind(riff(vp8x, anmf(vp8l), anmf([...ascii('VP8L'), ...u32(99), 1]))), 'broken');
  assert.equal(kind(riff(vp8x, anmf(vp8l), riffChunk('ANMF', [1]))), 'broken');
  assert.equal(kind(riff(anmf(vp8l), anmf(vp8l))), 'broken');
});

test('a WebP frame whose picture is not its own size is broken, before anything opens it', () => {
  const one = riffChunk('ANMF', [...u24(0), ...u24(0), ...u24(0), ...u24(0), ...u24(100), 0, ...lossless(16384, 16384)]);
  assert.equal(kind(riff(riffChunk('VP8X', [2, 0, 0, 0, ...u24(0), ...u24(0)]), one, one)), 'broken');
  const lossy = (w: number) => riffChunk('VP8 ', [0x10, 0x02, 0x00, 0x9d, 0x01, 0x2a, ...u16(w), ...u16(4)]);
  assert.equal(kind(riff(vp8x, anmf(vp8l), anmf(lossy(4)))), 'moves');
  assert.equal(kind(riff(vp8x, anmf(vp8l), anmf(lossy(5)))), 'broken');
  assert.equal(kind(riff(vp8x, anmf(vp8l), anmf(lossless(4, 5)))), 'broken');
});

test('a WebP cut between chunks, or with junk inside a frame, is broken; an odd part before the frames is stepped over', () => {
  const whole = riff(vp8x, anmf(vp8l), anmf(vp8l), anmf(vp8l));
  assert.equal(moves(whole).frames.length, 3);
  assert.equal(kind(whole.slice(0, -anmf(vp8l).length)), 'broken');
  assert.equal(kind(riff(vp8x, anmf(vp8l), anmf([...vp8l, 1, 2, 3]))), 'broken');
  assert.equal(moves(riff(vp8x, riffChunk('ICCP', [1, 2, 3]), anmf(vp8l), anmf(vp8l))).frames.length, 2);
});

test('the largest color tables are carried whole', () => {
  const colors = Array.from({ length: 768 }, (_, i) => i % 251);
  const frame = moves([...ascii('GIF89a'), ...u16(4), ...u16(4), 0x87, 0, 0, ...colors, ...image(), ...image(), 0x3b]).frames[1]!;
  assert.ok(text(frame.file).includes(text(new Uint8Array(colors))));
  const png2 = moves(apng(chunk('PLTE', colors), fctl(4, 4), idat, fctl(4, 4), fdat(3))).frames[1]!;
  assert.ok(text(png2.file).includes(`PLTE${text(new Uint8Array(colors))}`));
});

test('a large GIF moves when split, and is held by the plan', () => {
  const split = moves([...head(3000, 3000), ...image(3000, 3000), ...image(3000, 3000), 0x3b]);
  assert.equal(planMotion(1000, split).kind, 'held');
});

test('WebP and APNG frames stop at the same count', () => {
  const many = <T>(one: T) => Array<T>(3005).fill(one);
  assert.equal(moves(riff(vp8x, ...many(anmf(vp8l)))).frames.length, 3001);
  assert.equal(moves(apng(fctl(4, 4), idat, ...many([...fctl(4, 4), ...fdat(3)]))).frames.length, 3001);
});

test('an unnamed disposal keeps, and the older GIF signature is read', () => {
  const six = [0x21, 0xf9, 4, 6 << 2, 5, 0, 0, 0];
  assert.equal(moves(gif(image(), six, image())).frames[1]!.after, 'keep');
  assert.equal(moves([...ascii('GIF87a'), ...gif(image(), image()).slice(6)]).frames.length, 2);
});
