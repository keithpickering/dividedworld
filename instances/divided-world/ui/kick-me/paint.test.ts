/**
 * Kick Me's painting arithmetic (docs/plans/2026-12-06-kick-me-renders-design.md, sections 1 and 2). The wrap numbers are worked out by hand in
 * linear light (lin(128/255) = 0.215861), then rounded to sRGB 8 bits; none is read from the code. A pixel is [r, g, b, a] in 0..255.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Quadrant } from '../../../../engine/rules/types.ts';
import {
  BOO_CAP, SHEET, uvPoint, encodeSrgb, SOLES, SOLE_LENGTH, SPLOTCHES, boosOf, isBooOf, printsOf, splotchesOf, unpackUv, wrapPixels,
} from './paint.ts';
import { rng } from '../steel-chair/body.ts';
import { seedOfIds } from '../steel-chair/seed.ts';

const near = (got: ArrayLike<number>, want: number[], tol = 1) => {
  assert.equal(got.length, want.length);
  for (let i = 0; i < want.length; i++) assert.ok(Math.abs(got[i]! - want[i]!) <= tol, `channel ${i}: got ${got[i]}, want ${want[i]} (all: ${Array.from(got)})`);
};
const px = (...p: number[][]) => new Uint8ClampedArray(p.flat());

test('unpackUv gives u and v to 1/4096, and (0, 0, 0) gives none', () => {
  assert.equal(unpackUv(0, 0, 0), null);
  const a = unpackUv(255, 255, 255)!;
  assert.equal(a.u, 1);
  assert.equal(a.v, 1);
  // r = 128, b = 0x30: u = 128 x 16 + 3 = 2051, v = g x 16 + 0 with g = 1 -> 16
  const b = unpackUv(128, 1, 0x30)!;
  assert.ok(Math.abs(b.u - 2051 / 4095) < 1e-9);
  assert.ok(Math.abs(b.v - 16 / 4095) < 1e-9);
  // round trip over a lattice
  for (const [u, v] of [[1, 0], [4095, 4094], [1234, 3210], [0, 7]] as const) {
    const p = unpackUv(u >> 4, v >> 4, ((u & 15) << 4) | (v & 15))!;
    assert.ok(Math.abs(p.u - u / 4095) < 1e-9 && Math.abs(p.v - v / 4095) < 1e-9);
  }
});

test('wrapPixels: a sign, tape over a sign, a shadow alone, and nothing', () => {
  const sheet = px([128, 128, 128, 255], [128, 128, 128, 255], [128, 128, 128, 255], [128, 128, 128, 255]); // 2 x 2 gray
  const shade = px([255, 255, 255, 255], [255, 255, 255, 255], [0, 0, 0, 0], [0, 0, 0, 0]);
  const uv = px([1, 1, 0, 255], [1, 1, 0, 255], [0, 0, 0, 255], [0, 0, 0, 255]);
  const tape = px([0, 0, 0, 0], [255, 255, 255, 128], [0, 0, 0, 0], [0, 0, 0, 0]);
  const shadow = px([0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 128], [0, 0, 0, 0]);
  // sign: 1 x 2 x 0.215861 = 0.431721 -> sRGB 176, opaque
  // tape over sign: ta = 128/255 = 0.501961; pre = 0.501961 + 0.215861 x 0.498039 = 0.609467 -> sRGB 205 (204.8); A = 1
  // shadow alone: black, A = 128/255 -> 128; nothing: clear
  const out = wrapPixels(sheet, 2, 2, shade, uv, tape, shadow, 2, 2, 2);
  near(out.subarray(0, 4), [176, 176, 176, 255]);
  // the tape case uses the same exposure 2: sign pre = 0.431721; pre = 0.501961 + 0.431721 x 0.498039 = 0.716981 -> sRGB 220 (219.6)
  near(out.subarray(4, 8), [220, 220, 220, 255]);
  near(out.subarray(8, 12), [0, 0, 0, 128]);
  near(out.subarray(12, 16), [0, 0, 0, 0]);
  assert.ok(out instanceof Uint8ClampedArray && out.length === 16);
});

test('wrapPixels samples bilinearly in linear light, and a half-covered shade scales the sign by its alpha', () => {
  const sheet = px([0, 0, 0, 255], [255, 255, 255, 255]); // 2 x 1: black, white
  // u = 2048/4095 = 0.500122 -> x = 0.500122 (sw - 1 = 1); the linear mix of lin(0) = 0 and lin(255) = 1 is 0.500122 -> sRGB 187.5
  const uv2 = px([128, 0, 0x01, 255]); // u = 128 x 16 + 0 = 2048; v = 0 x 16 + 1 = 1 -> y = (1 - 1/4095) x 0 = 0
  const shade = px([255, 255, 255, 255]);
  const none = px([0, 0, 0, 0]);
  const out = wrapPixels(sheet, 2, 1, shade, uv2, none, none, 1, 1, 1);
  near(out, [188, 188, 188, 255], 1);
  // the shade's alpha 128: pre = 0.500122 x 0.501961 = 0.251041 -> sRGB 140.8 (141); A = 0.501961 -> 128; the output divides A out
  const half = px([255, 255, 255, 128]);
  near(wrapPixels(sheet, 2, 1, half, uv2, none, none, 1, 1, 1), [188, 188, 188, 128], 1);
});

test('printsOf: the same play gives the same list, a longer list starts with the shorter one, and each print is in bounds', () => {
  const a = printsOf('play-1', 3);
  assert.equal(a.length, 3);
  assert.deepEqual(printsOf('play-1', 3), a);
  assert.deepEqual(printsOf('play-1', 5).slice(0, 3), a);
  assert.notDeepEqual(printsOf('play-2', 3), a);
  assert.deepEqual(printsOf('play-1', 0), []);
  const edge = SOLE_LENGTH / 3;
  for (let s = 0; s < 200; s++) {
    for (const p of printsOf(`p${s}`, 4)) {
      assert.ok(p.x >= -edge && p.x <= SHEET.w + edge, `x ${p.x}`);
      assert.ok(p.y >= -edge && p.y <= SHEET.h + edge, `y ${p.y}`);
      assert.ok(p.angle >= 0 && p.angle < 2 * Math.PI);
      assert.ok(p.scale >= 0.95 && p.scale <= 1.2);
      assert.ok(Number.isInteger(p.sole) && p.sole >= 0 && p.sole < SOLES);
      assert.ok(p.grain.x >= 0 && p.grain.x <= 256 && p.grain.y >= 0 && p.grain.y <= 256);
      assert.ok(Math.hypot(p.drag.dx, p.drag.dy) <= 20);
      assert.ok(p.grit.length >= 6 && p.grit.length <= 18);
      for (const g of p.grit) assert.ok(Number.isFinite(g.x) && Number.isFinite(g.y) && g.r > 0);
      assert.match(p.mud, /^#[0-9a-f]{6}$/);
    }
  }
  assert.ok(new Set(Array.from({ length: 200 }, (_, s) => printsOf(`p${s}`, 1)[0]!.mud)).size === 3, 'three muds, all used');
});

test('splotchesOf: the same, for dirt', () => {
  const a = splotchesOf('play-1', 4);
  assert.equal(a.length, 4);
  assert.deepEqual(splotchesOf('play-1', 4), a);
  assert.deepEqual(splotchesOf('play-1', 9).slice(0, 4), a);
  assert.notDeepEqual(splotchesOf('play-2', 4), a);
  for (let s = 0; s < 200; s++) {
    for (const p of splotchesOf(`p${s}`, 6)) {
      assert.ok(p.x >= 0 && p.x <= SHEET.w && p.y >= 0 && p.y <= SHEET.h);
      assert.ok(p.angle >= 0 && p.angle < 2 * Math.PI);
      assert.ok(p.scale >= 0.7 && p.scale <= 1.4);
      assert.ok(Number.isInteger(p.index) && p.index >= 0 && p.index < SPLOTCHES);
      assert.ok(p.alpha >= 0.35 && p.alpha <= 0.6);
      assert.match(p.color, /^#[0-9a-f]{6}$/);
    }
  }
});

test('boosOf: growth of the boo kinds since the play, never below zero, capped, and none when a count is absent', () => {
  const isBoo = (k: string) => k.startsWith('b');
  assert.equal(BOO_CAP, 12);
  assert.equal(boosOf({ b1: 5, b2: 3, y: 9 }, { b1: 2, y: 1 }, isBoo), 6); // 3 + 3; the yes is not a boo
  assert.equal(boosOf({ b1: 1 }, { b1: 4 }, isBoo), 0); // never below zero
  assert.equal(boosOf({ b1: 3, b2: 1 }, { b1: 5, b2: 0 }, isBoo), 1); // one kind's fall does not cancel another's rise
  assert.equal(boosOf({ b1: 100 }, {}, isBoo), BOO_CAP);
  assert.equal(boosOf(null, {}, isBoo), 0);
  assert.equal(boosOf({ b1: 3 }, null, isBoo), 0);
  assert.equal(boosOf(undefined, { b1: 1 }, isBoo), 0);
  assert.equal(boosOf({ b1: 3 }, undefined, isBoo), 0);
});

test('isBooOf: a kind counts only where its quadrant is single and one of the Gimmick\'s', () => {
  const reactions: { key: string; quadrant: Quadrant }[] = [
    { key: 'tomato', quadrant: 'excitedNegative' }, { key: 'yawn', quadrant: 'boredNegative' },
    { key: 'heart', quadrant: 'excitedPositive' }, { key: 'dup', quadrant: 'excitedNegative' },
  ];
  const local: { key: string; quadrant: Quadrant }[] = [{ key: 'x-1f4a9', quadrant: 'boredNegative' }, { key: 'dup', quadrant: 'excitedPositive' }, { key: 'x-1f600', quadrant: 'calmPositive' }];
  const isBoo = isBooOf(reactions, local, ['excitedNegative', 'boredNegative']);
  assert.equal(isBoo('tomato'), true);
  assert.equal(isBoo('yawn'), true);
  assert.equal(isBoo('x-1f4a9'), true); // a local kind
  assert.equal(isBoo('heart'), false); // another quadrant
  assert.equal(isBoo('x-1f600'), false);
  assert.equal(isBoo('dup'), false); // found twice, with two quadrants: no single quadrant
  assert.equal(isBoo('😀'), false); // in neither list
});

test('each kick and each splotch draws from its own seed: [play, "kick", k] and [play, "boo", j]', () => {
  const edge = SOLE_LENGTH / 3;
  for (const k of [0, 2]) {
    const r = rng(seedOfIds(['p-seed', 'kick', String(k)]));
    assert.equal(printsOf('p-seed', 3)[k]!.x, -edge + r() * (SHEET.w + 2 * edge));
  }
  for (const j of [0, 4]) {
    const r = rng(seedOfIds(['p-seed', 'boo', String(j)]));
    assert.equal(splotchesOf('p-seed', 5)[j]!.x, r() * SHEET.w);
  }
});

test('encodeSrgb stays within one byte of the exact encode, and clamps', () => {
  const exact = (c: number) => Math.round((c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055) * 255);
  for (let i = 0; i <= 20000; i++) assert.ok(Math.abs(encodeSrgb(i / 20000) - exact(i / 20000)) <= 1, `at ${i / 20000}`);
  assert.equal(encodeSrgb(-3), 0);
  assert.equal(encodeSrgb(7), 255);
});

const CLEAR = [0, 0, 0, 0];
const gray = px([128, 128, 128, 255]);
const UV = px([1, 1, 0, 255]);
const wrap1 = (shade: number[], uv: Uint8ClampedArray, tape: number[], shadow: number[], exposure = 1) =>
  wrapPixels(gray, 1, 1, px(shade), uv, px(tape), px(shadow), 1, 1, exposure);

test('wrapPixels: a shade with alpha 0 draws no sign even where the uv is valid', () => {
  near(wrap1([255, 255, 255, 0], UV, CLEAR, CLEAR), [0, 0, 0, 0]);
});

test('wrapPixels: a shadow under a half-alpha sign adds alpha and no color', () => {
  // sign: pre = 0.215861 x 0.501961 = 0.108354, a = 0.501961; shadow 0.501961 under: a = 0.501961 + 0.501961 x 0.498039 = 0.752 -> 192
  // color = sRGB(0.108354 / 0.752) = sRGB(0.14409) -> 1.055 x 0.14409^0.41667 - 0.055 = 0.4197 -> 107
  near(wrap1([255, 255, 255, 128], UV, CLEAR, [0, 0, 0, 128]), [107, 107, 107, 192]);
});

test('wrapPixels: tape alone on empty space is the tape color at its alpha', () => {
  near(wrap1(CLEAR, px([0, 0, 0, 0]), [200, 150, 50, 128], CLEAR), [200, 150, 50, 128]);
});

test('wrapPixels: a large exposure clamps at white', () => {
  near(wrap1([255, 255, 255, 255], UV, CLEAR, CLEAR, 100), [255, 255, 255, 255]);
});

test('wrapPixels throws on layers or a sheet of the wrong size', () => {
  const four = new Uint8ClampedArray(4);
  assert.throws(() => wrapPixels(gray, 1, 1, new Uint8ClampedArray(8), four, four, four, 1, 1, 1), /not one size/);
  assert.throws(() => wrapPixels(gray, 2, 1, four, four, four, four, 1, 1, 1), /not sw x sh/);
});

test('wrapPixels: u = 1 and v = 0 sample the sheet\'s far-right, bottom pixel', () => {
  const sheet = px([255, 255, 255, 255], [0, 0, 0, 255], [0, 0, 0, 255], [200, 200, 200, 255]); // 2 x 2: bottom-right is 200
  const white = px([255, 255, 255, 255]);
  const none = px([0, 0, 0, 0]);
  // u = 4095 (r = 255, b high nibble 15), v = 0 (g = 0, b low nibble 0): the bottom-right pixel
  const out = wrapPixels(sheet, 2, 2, white, px([255, 0, 0xff & 0xf0, 255]), none, none, 1, 1, 1);
  near(out, [200, 200, 200, 255]);
  // u = 0 (r = 0), v = 1 (g = 255, b low = 15): the top-left, 255
  near(wrapPixels(sheet, 2, 2, white, px([0, 255, 0x0f, 255]), none, none, 1, 1, 1), [255, 255, 255, 255]);
});

test('uvPoint finds the frame pixel the sheet point is drawn at, ignores pixels with no sign, and answers null for an empty frame', () => {
  // a 3 x 1 frame over a 5 x 3 sheet (sw - 1 = 4, sh - 1 = 2): pixel 0 has no sign, pixel 1 is u = 0 v = 1 (the sheet's top left), pixel 2 is u = 1 v = 0 (its bottom right)
  const uv = px([0, 0, 0, 255], [0, 255, 0x0f, 255], [255, 0, 0xf0, 255]);
  const top = uvPoint(uv, 3, 1, 5, 3, 0, 0)!;
  near([top.x * 3, top.y], [1.5, 0.5], 1e-9);
  near(Array.from([uvPoint(uv, 3, 1, 5, 3, 4, 2)!.x * 3]), [2.5], 1e-9);
  near(Array.from([uvPoint(uv, 3, 1, 5, 3, 900, 900)!.x * 3]), [2.5], 1e-9); // off the sheet: the nearest edge of the sign
  assert.equal(uvPoint(px([0, 0, 0, 255], [0, 0, 0, 0]), 2, 1, 5, 3, 1, 1), null);
});
