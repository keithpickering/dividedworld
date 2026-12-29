/**
 * Cut to Pieces' sounds (sounds/cut-to-pieces/make.mjs, beside which check-sounds.mjs allows no test; docs/plans/2026-12-28-cut-to-pieces-plan.md, Task 3): the script is
 * deterministic, so what it writes is byte for byte what is committed; each file is mono 16-bit PCM at 44,100 Hz, the plan's length, the sound card's work, and ends in
 * silence; and each has the shape the plan hears in it: six scrapes a beat apart, a thump and then small knocks, a double tick, a duller knock, and the click again with
 * four rising notes.
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import './url-loader-stub.ts';

const here = path.dirname(fileURLToPath(import.meta.url));
const dir = path.join(here, 'sounds', 'cut-to-pieces');
const RATE = 44100;
const scratch: string[] = [];
const fresh = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'cut-to-pieces-')); scratch.push(d); return d; };
after(() => { for (const d of scratch) fs.rmSync(d, { recursive: true, force: true }); });

/** Each sound and the seconds the plan gives it. */
const SOUNDS = [['blade', 0.8], ['burst', 0.7], ['click', 0.1], ['drop', 0.15], ['finish', 0.8]] as const;
const fileOf = (name: string) => `cut-to-pieces-${name}.wav`;
const NAMES = SOUNDS.map(([n]) => fileOf(n));
const committed = (name: string) => fs.readFileSync(path.join(dir, fileOf(name)));
const samples = (name: string): number[] => { const b = committed(name); return Array.from({ length: (b.length - 44) / 2 }, (_, i) => b.readInt16LE(44 + i * 2) / 32767); };
const at = (seconds: number) => Math.round(seconds * RATE);
const slice = (s: number[], from: number, to: number) => s.slice(at(from), at(to));
const peak = (s: number[]) => s.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
const rms = (s: number[]) => Math.sqrt(s.reduce((a, v) => a + v * v, 0) / s.length);

/** The power in each frequency bin of `s`, padded to a power of two (a radix-2 FFT). */
const spectrum = (s: number[]) => {
  let n = 2;
  while (n < s.length) n *= 2;
  const re = Array.from({ length: n }, (_, i) => s[i] ?? 0), im = new Array<number>(n).fill(0);
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) [re[i], re[j]] = [re[j]!, re[i]!];
  }
  for (let len = 2; len <= n; len *= 2) {
    for (let i = 0; i < n; i += len) {
      for (let k = 0; k < len / 2; k++) {
        const w = (-2 * Math.PI * k) / len, c = Math.cos(w), d = Math.sin(w), a = i + k, b = a + len / 2;
        const x = re[b]! * c - im[b]! * d, y = re[b]! * d + im[b]! * c;
        re[b] = re[a]! - x; im[b] = im[a]! - y; re[a] = re[a]! + x; im[a] = im[a]! + y;
      }
    }
  }
  /* Up to 11,025 Hz: above it is the sound card's hold repeating what is below. */
  return Array.from({ length: n / 4 }, (_, i) => ({ hz: (i * RATE) / n, power: re[i]! ** 2 + im[i]! ** 2 }));
};
const power = (s: number[], lo: number, hi: number) => spectrum(s).reduce((a, b) => a + (b.hz >= lo && b.hz < hi ? b.power : 0), 0);
const centroid = (s: number[]) => { const b = spectrum(s); return b.reduce((a, v) => a + v.hz * v.power, 0) / b.reduce((a, v) => a + v.power, 0); };
const loudestHz = (s: number[]) => spectrum(s).reduce((m, v) => (v.power > m.power ? v : m)).hz;

/** The starts, in seconds, of the separate strikes in `s`: the loudest of each `hop` rises past `on` of the loudest of all, after having been under `off` of it. */
const onsets = (s: number[], hop: number, on: number, off: number) => {
  const env = Array.from({ length: Math.floor(s.length / at(hop)) }, (_, i) => peak(s.slice(i * at(hop), (i + 1) * at(hop))));
  const top = Math.max(...env), out: number[] = [];
  let armed = true;
  env.forEach((v, i) => {
    if (armed && v > on * top) { out.push((i * at(hop)) / RATE); armed = false; } else if (v < off * top) armed = true;
  });
  return out;
};

test('the script writes exactly the committed files, the same bytes on every run', () => {
  const a = fresh();
  const b = fresh();
  execFileSync(process.execPath, [path.join(dir, 'make.mjs'), a]);
  execFileSync(process.execPath, [path.join(dir, 'make.mjs'), b]);
  assert.deepEqual(fs.readdirSync(a).sort(), [...NAMES].sort());
  for (const f of NAMES) {
    assert.ok(fs.readFileSync(path.join(a, f)).equals(fs.readFileSync(path.join(dir, f))), `${f} is not what make.mjs writes (run it and commit the file)`);
    assert.ok(fs.readFileSync(path.join(b, f)).equals(fs.readFileSync(path.join(dir, f))), `${f} differs between two runs`);
  }
});

test('the sound card is AdFlock\'s, character for character, and nothing is drawn from Math.random', () => {
  const card = (file: string) => /const card = \(s\) => \{[\s\S]*?\n\};/.exec(fs.readFileSync(file, 'utf8'))?.[0];
  assert.ok(card(path.join(dir, 'make.mjs')));
  assert.equal(card(path.join(dir, 'make.mjs')), card(path.join(here, 'sounds', 'adflock', 'make.mjs')));
  assert.ok(!fs.readFileSync(path.join(dir, 'make.mjs'), 'utf8').includes('Math.random()'));
});

for (const [name, seconds] of SOUNDS) {
  test(`${name} is mono 16-bit PCM at 44,100 Hz, ${seconds} s long`, () => {
    const b = committed(name);
    assert.equal(b.toString('ascii', 0, 4), 'RIFF');
    assert.deepEqual([b.readUInt16LE(22), b.readUInt32LE(24), b.readUInt16LE(34)], [1, RATE, 16]);
    assert.ok(Math.abs(b.readUInt32LE(40) / 2 / RATE - seconds) < 0.005, `${b.readUInt32LE(40) / 2 / RATE} s`);
  });

  test(`${name}: every sample is k/127 of full scale, held for two, at the card's peak, and it ends in silence`, () => {
    const s = samples(name);
    s.forEach((v, i) => assert.equal(Math.round(v * 32767), Math.round((Math.round(v * 127) / 127) * 32767), `sample ${i} is not k/127`));
    for (let i = 0; i + 1 < s.length; i += 2) assert.equal(s[i], s[i + 1], `samples ${i} and ${i + 1} differ`);
    assert.ok(peak(s) >= 0.6 && peak(s) <= 0.8, `peak ${peak(s)}`);
    assert.ok(peak(s.slice(-at(0.005))) <= 0.02, `the last 5 ms reach ${peak(s.slice(-at(0.005)))}`);
  });
}

test('blade is six bright scrapes an even beat apart over 800 ms, each climbing a little', () => {
  const s = samples('blade');
  const starts = onsets(s, 0.005, 0.35, 0.08);
  assert.equal(starts.length, 6, `onsets at ${starts.join(', ')}`);
  starts.forEach((t, i) => assert.ok(Math.abs(t - (i * 0.8) / 6) < 0.02, `scrape ${i} starts at ${t} s`));
  assert.ok(power(s, 3000, 12000) > 0.75 * power(s, 0, 12000), 'not bright');
  const pitch = (i: number) => centroid(slice(s, (i * 0.8) / 6, (i * 0.8) / 6 + 0.1));
  assert.ok(pitch(5) > pitch(0) * 1.1, `the last scrape is ${pitch(5)} Hz against the first's ${pitch(0)}`);
});

test('burst is a low thump, then small quieter knocks, several of them apart', () => {
  const s = samples('burst');
  const low = (from: number, to: number) => power(slice(s, from, to), 30, 300);
  assert.ok(low(0, 0.15) > 10 * low(0.15, 0.7), `low ${low(0, 0.15)} at the start, ${low(0.15, 0.7)} after`);
  const later = slice(s, 0.15, 0.7);
  assert.ok(onsets(later, 0.004, 0.3, 0.15).length >= 5, `${onsets(later, 0.004, 0.3, 0.15).length} knocks`);
  const knocks = peak(later) / peak(slice(s, 0, 0.1));
  assert.ok(knocks > 0.25 && knocks < 0.75, `the knocks peak at ${knocks} of the thump`);
  assert.ok(centroid(later) > 700 && centroid(later) < 3500, `the knocks sit at ${centroid(later)} Hz`);
});

test('click is a double tick: the second, lower, 25 ms after the first', () => {
  const s = samples('click');
  const starts = onsets(s, 0.002, 0.45, 0.25);
  assert.equal(starts.length, 2, `onsets at ${starts.join(', ')}`);
  assert.ok(starts[0]! < 0.004 && Math.abs(starts[1]! - 0.025) <= 0.004, `onsets at ${starts.join(', ')}`);
  assert.ok(loudestHz(slice(s, 0, 0.022)) > 2 * loudestHz(slice(s, 0.025, 0.05)));
});

test('drop is one knock, clearly lower and duller than the click', () => {
  const starts = onsets(samples('drop'), 0.01, 0.5, 0.3);
  assert.equal(starts.length, 1, `onsets at ${starts.join(', ')}`);
  assert.ok(centroid(samples('drop')) < 0.4 * centroid(samples('click')), `drop ${centroid(samples('drop'))} Hz, click ${centroid(samples('click'))} Hz`);
  assert.ok(loudestHz(samples('drop')) < 300);
});

test('finish is the click, then four rising notes, the last ringing on, and no louder than AdFlock\'s fanfare', () => {
  const s = samples('finish');
  const a = slice(s, 0, 0.09), b = slice(samples('click'), 0, 0.09);
  const dot = (x: number[], y: number[]) => x.reduce((m, v, i) => m + v * y[i]!, 0);
  const alike = dot(a, b) / Math.sqrt(dot(a, a) * dot(b, b));
  assert.ok(alike > 0.98, `its first 90 ms match the click by ${alike}`);
  const notes = [0, 1, 2, 3].map((k) => loudestHz(slice(s, 0.1 + 0.09 * k, 0.18 + 0.09 * k)));
  [523, 659, 784, 1047].forEach((hz, k) => assert.ok(Math.abs(notes[k]! / hz - 1) < 0.03, `note ${k} is ${notes[k]} Hz, not ${hz}`));
  assert.ok(rms(slice(s, 0.55, 0.65)) > 0.03, 'the last note does not ring');
  const loudest = (x: number[]) => { let m = 0; for (let i = 0; i + at(0.05) <= x.length; i += at(0.01)) m = Math.max(m, rms(x.slice(i, i + at(0.05)))); return m; };
  const b2 = fs.readFileSync(path.join(here, 'sounds', 'adflock', 'adflock-fanfare.wav'));
  const fanfare = Array.from({ length: (b2.length - 44) / 2 }, (_, i) => b2.readInt16LE(44 + i * 2) / 32767);
  assert.ok(loudest(s) <= loudest(fanfare), `${loudest(s)} against the fanfare's ${loudest(fanfare)}`);
});

test('the instance names the five slots on their files, each at CUT_LEVEL', async () => {
  const { CUT_LEVEL, sounds } = await import('./sounds.ts');
  assert.equal(CUT_LEVEL, 0.6);
  for (const [name] of SOUNDS) {
    const slot = sounds.slots.find((s) => s.key === `cutToPieces.${name}`);
    assert.ok(slot, `no cutToPieces.${name} slot`);
    assert.equal(slot.src, `vite-url:./sounds/cut-to-pieces/${fileOf(name)}`);
    assert.equal(slot.gain, CUT_LEVEL);
    assert.equal(Object.isFrozen(slot), true);
  }
});
