/** Deplatformer's music folder and what it renders, the builder's tests (docs/plans/2027-01-01-deplatformer-plan.md, Task 6). */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { cutFanfare, cutTune } from './music/make.mjs';
import { when } from './music/song.js';
import { arrange } from './music/song.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const folder = path.join(here, 'music');
const bench = path.join(here, '..', '..', '..', '..', 'docs', 'research', '2026-12-31-deplatformer');
const same = (a: string, b: string) => fs.readFileSync(a).equals(fs.readFileSync(b));
const RATE = 44100;

describe('the music folder', () => {
  test('holds the named files and no other', () => {
    assert.deepEqual(fs.readdirSync(folder).sort(), ['README.md', 'make-band.py', 'make.mjs', 'music.js', 'song.js', 'takes']);
    assert.deepEqual(fs.readdirSync(path.join(folder, 'takes')).sort(), fs.readdirSync(path.join(bench, 'takes')).sort());
  });

  test('song.js, music.js, make-band.py and the takes are the bench\'s, byte for byte', () => {
    for (const f of ['song.js', 'music.js', 'make-band.py', ...fs.readdirSync(path.join(bench, 'takes')).map((t) => `takes/${t}`)]) {
      assert.ok(same(path.join(folder, f), path.join(bench, f)), f);
    }
  });
});

/* A render whose every sample is different, so a sample in the wrong place shows. */
const ramp = (n: number) => [Float32Array.from({ length: n }, (_, i) => Math.sin(i * 0.013) * 0.5 + i / n / 4), Float32Array.from({ length: n }, (_, i) => Math.cos(i * 0.017) * 0.4)];

describe('the tune\'s cut', () => {
  const o = { rate: 1000, start: 0.05, lead: 0.3, round: 1.2, seam: 0.02 };
  const x = ramp(3000);
  const { channels, loopFrom } = cutTune(x, o);
  const y = channels[0]!;
  const a = Math.round((o.start + o.lead - o.seam) * o.rate);

  test('is the opening and a bar, then exactly one round, from the song\'s start', () => {
    const start = Math.round(o.start * o.rate);
    assert.equal(loopFrom, a - start);
    assert.equal(y.length - loopFrom, Math.round(o.round * o.rate));
    assert.equal(y[0], x[0]![start]);
    assert.equal(y[loopFrom], x[0]![a]);
  });

  test('ends on what comes just before the loop\'s start, so the wrap is continuous', () => {
    assert.ok(Math.abs(y.at(-1)! - x[0]![a - 1]!) < 1e-6);
    /* The fade leaves everything before it alone. */
    const seam = Math.round(o.seam * o.rate), start = a - loopFrom, before = y.length - seam - 1;
    assert.equal(y[before], x[0]![start + before]);
  });
});

/* The two sides of the seam are the same bar a round apart, all but one signal: an equal-power fade would swell them by 3 dB at every wrap. */
test('the tune is as loud across its seam as either side of it', () => {
  const wave = Float32Array.from({ length: 3000 }, (_, i) => Math.sin((2 * Math.PI * i) / 40) * 0.5);
  const { channels } = cutTune([wave], { rate: 1000, start: 0.05, lead: 0.3, round: 1.2, seam: 0.02 });
  const from = Math.round(0.05 * 1000);
  channels[0]!.forEach((v, i) => assert.ok(Math.abs(v - wave[from + i]!) < 1e-5, `sample ${i}: ${v}, not ${wave[from + i]}`));
});

test('the fanfare is cut from the song\'s start to where its tail has gone, with a short fade', () => {
  const x = [new Float32Array(2000)];
  x[0]!.fill(0.5, 50, 500);
  x[0]!.fill(0.0001, 500);
  const { channels } = cutFanfare(x, { rate: 1000, start: 0.05, floor: 0.001, fade: 0.05 });
  const y = channels[0]!;
  assert.equal(y.length, 450 + 50, 'the last sample over the floor, and the fade');
  assert.equal(y[0], 0.5);
  assert.equal(y.at(-1), 0);
});

/** The samples an MP3 holds, by its first frame's Info header and LAME tag: its frames of 1152, less the encoder's delay and padding. */
function lengthOf(file: string): number {
  const b = fs.readFileSync(file);
  const at = b.indexOf('Info') >= 0 ? b.indexOf('Info') : b.indexOf('Xing');
  const flags = b.readUInt32BE(at + 4);
  const frames = b.readUInt32BE(at + 8);
  const lame = at + 8 + (flags & 1 ? 4 : 0) + (flags & 2 ? 4 : 0) + (flags & 4 ? 100 : 0) + (flags & 8 ? 4 : 0);
  const gap = b.readUIntBE(lame + 21, 3);
  return frames * 1152 - (gap >> 12) - (gap & 0xfff);
}

test('the shipped tune loops over exactly one round of the song: its loopFrom and the round are its length', () => {
  const round = when(arrange().steps) - when(arrange().intro);
  const sounds = fs.readFileSync(path.join(here, '..', 'sounds.ts'), 'utf8');
  const loopFrom = Number(/'deplatformer\.tune'[^\n]*loopFrom: ([\d.]+)/.exec(sounds)?.[1]);
  const length = lengthOf(path.join(here, '..', 'sounds', 'music', 'deplatformer.mp3'));
  assert.equal(length - Math.round(loopFrom * RATE), Math.round(round * RATE), `${length} samples, loopFrom ${loopFrom}`);
  /* Two bars of opening and one of the round, less the 20 ms the fade keeps off the downbeat. */
  assert.ok(Math.abs(loopFrom - (when(48) - 0.02)) < 1 / RATE, String(loopFrom));
});
