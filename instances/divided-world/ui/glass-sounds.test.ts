/**
 * The glass sounds' script (sounds/glass/make.mjs; docs/plans/2026-12-14-glass-sounds-plan.md, Task 3): it is deterministic, so what it
 * writes is byte for byte what is committed; the files are the format the slots expect (32,000 Hz, 16 bits, two channels for a pane that
 * crosses and one for the rest) and the set is the plan's list, no more and no fewer; a left pane is its right pane with the channels
 * swapped; a Snappy pane is shorter than its Smooth; and a higher tab is a higher note.
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { GLASS_CUES, cuePlay } from '../../../engine/ui/glass/cues.ts';
import { MAP } from '../../../engine/ui/types.ts';
import './url-loader-stub.ts';

const here = path.dirname(fileURLToPath(import.meta.url));
const glass = process.env.GLASS_DIR ?? path.join(here, 'sounds', 'glass');
const scratch: string[] = [];
const fresh = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'glass-')); scratch.push(d); return d; };
after(() => { for (const d of scratch) fs.rmSync(d, { recursive: true, force: true }); });
const run = (dir: string) => execFileSync(process.execPath, [path.join(glass, 'make.mjs'), dir]);

const range = (n: number, from = 0) => Array.from({ length: n }, (_, i) => i + from);
const QUADRANTS = ['excitedPositive', 'calmPositive', 'boredNegative', 'excitedNegative'];
const FEELS = ['smooth', 'snappy'];
const SIDES = ['left', 'right'];
const names = (): string[] => [
  ...QUADRANTS.map((q) => `press-${q}`), 'undo', 'picker-open', 'picker-close', 'confirm', 'primary', 'secondary', 'quiet', 'dead',
  'toggle-on', 'toggle-off', 'toast', 'refusal', 'link',
  ...range(12).map((i) => `tab-${i}`), 'subtab-0', 'subtab-1', ...range(12).map((i) => `step-${i}`), ...range(3, 1).map((i) => `tick-${i}`),
  ...QUADRANTS.map((q) => `land-${q}`),
  ...['screen', 'strip'].flatMap((k) => FEELS.flatMap((f) => SIDES.map((s) => `${k}-${f}-${s}`))),
  ...['open', 'close'].flatMap((d) => FEELS.map((f) => `dialog-${d}-${f}`)), 'dialog-open-still', 'dialog-close-still',
  ...['open', 'close'].flatMap((d) => [...FEELS, 'still'].map((f) => `pane-${d}-${f}`)),
  'menu-back', 'arm-sweet', 'arm-salty', 'arm-pepperoni',
  ...range(4).map((i) => `fill-text-${i}`), ...range(4).map((i) => `fill-set-${i}`), ...range(10).map((i) => `fill-count-${i}`),
].map((n) => `${n}.wav`);
const NAMES = names();
const isStereo = (n: string) => /^(screen|strip)-/.test(n);

test('the files are the plan\'s list exactly, in the folder and from the script', () => {
  const made = fresh();
  run(made);
  const want = [...NAMES].sort();
  assert.deepEqual(fs.readdirSync(glass).filter((f) => f.endsWith('.wav')).sort(), want);
  assert.deepEqual(fs.readdirSync(made).sort(), want);
  assert.deepEqual(fs.readdirSync(glass).filter((f) => !f.endsWith('.wav')), ['make.mjs']);
});

test('two runs write the committed bytes', () => {
  const a = fresh();
  const b = fresh();
  run(a);
  run(b);
  for (const n of NAMES) {
    const made = fs.readFileSync(path.join(a, n));
    assert.ok(made.equals(fs.readFileSync(path.join(glass, n))), `${n} is not what make.mjs writes (run it and commit the files)`);
    assert.ok(made.equals(fs.readFileSync(path.join(b, n))), `${n} differs between two runs`);
  }
});

const read = (n: string) => {
  const b = fs.readFileSync(path.join(glass, n));
  return { b, pcm: new Int16Array(b.buffer.slice(b.byteOffset + 44, b.byteOffset + b.length)) };
};
const channel = (n: string, c: number) => { const { b, pcm } = read(n); const ch = b.readUInt16LE(22); return Int16Array.from({ length: pcm.length / ch }, (_, i) => pcm[i * ch + c]!); };

test('every file is a RIFF/WAVE at 32,000 Hz and 16 bits, one channel or, for a screen or strip pane, two, whose header tells its own length', () => {
  for (const n of NAMES) {
    const { b } = read(n);
    assert.deepEqual([b.toString('latin1', 0, 4), b.toString('latin1', 8, 12), b.toString('latin1', 36, 40)], ['RIFF', 'WAVE', 'data'], n);
    assert.deepEqual([b.readUInt16LE(20), b.readUInt16LE(22), b.readUInt32LE(24), b.readUInt16LE(34)], [1, isStereo(n) ? 2 : 1, 32000, 16], n);
    assert.equal(b.readUInt32LE(40), b.length - 44, n);
  }
});

test('no sample is at full scale, and every file is under 300 KB and is not silent', () => {
  for (const n of NAMES) {
    const { b, pcm } = read(n);
    let top = 0;
    for (const v of pcm) top = Math.max(top, Math.abs(v));
    assert.ok(top < 32767, `${n} reaches full scale`);
    assert.ok(top > 200, `${n} is silent`);
    assert.ok(b.length < 300 * 1024, `${n} is ${b.length} bytes`);
  }
});

test('a -left pane is its -right pane with the channels swapped', () => {
  for (const kind of ['screen', 'strip']) for (const f of FEELS) {
    const l = `${kind}-${f}-left.wav`, r = `${kind}-${f}-right.wav`;
    assert.deepEqual(channel(l, 0), channel(r, 1), l);
    assert.deepEqual(channel(l, 1), channel(r, 0), l);
    assert.notDeepEqual(channel(r, 0), channel(r, 1), `${r} is the same in both ears`);
  }
});

/** A pane's travel, in seconds, as make.mjs writes it (screen and strip, Smooth; Snappy is 0.7 of it). */
const TRAVEL: Record<string, number> = { screen: 0.34, strip: 0.13 };
/** The share of the right ear's energy in the first and in the second half of the pane's travel, taken after a second difference so the mono thump and hum do not hide the panned air. */
const rightShare = (n: string, travel: number): [number, number] => {
  const l = channel(n, 0), r = channel(n, 1), end = Math.round(travel * 32000), e = [[0, 0], [0, 0]] as [number, number][];
  for (let i = 2; i < end; i++) {
    const half = i < end / 2 ? 0 : 1;
    e[half]![0] += (l[i]! - 2 * l[i - 1]! + l[i - 2]!) ** 2;
    e[half]![1] += (r[i]! - 2 * r[i - 1]! + r[i - 2]!) ** 2;
  }
  return e.map(([a, b]) => b / (a + b)) as [number, number];
};

test('a -right pane travels right and a -left pane travels left: the ear it ends in has more of its energy in its last half than its first', () => {
  for (const kind of ['screen', 'strip']) for (const [f, speed] of [['smooth', 1], ['snappy', 0.7]] as const) {
    const travel = TRAVEL[kind]! * speed;
    const [r0, r1] = rightShare(`${kind}-${f}-right.wav`, travel);
    assert.ok(r1 > r0 + 0.05, `${kind}-${f}-right: right ear ${r0} then ${r1}`);
    const [l0, l1] = rightShare(`${kind}-${f}-left.wav`, travel);
    assert.ok(l1 < l0 - 0.05, `${kind}-${f}-left: right ear ${l0} then ${l1}`);
  }
});

test('the mix: the loudest file peaks at -1 dBFS (the menu\'s opening is the event band\'s file, event-open.wav, and not this set\'s: issue #1731)', () => {
  const want = Math.round(32767 * 10 ** (-1 / 20));
  const peak = (n: string) => { let top = 0; for (const v of read(n).pcm) top = Math.max(top, Math.abs(v)); return top; };
  assert.ok(Math.abs(Math.max(...NAMES.map(peak)) - want) <= 2, `the loudest file is not ${want}`);
  assert.equal(fs.existsSync(path.join(glass, 'menu-open.wav')), false, 'menu-open.wav is the event band\'s file now');
});

test('each Snappy is shorter than its Smooth', () => {
  const frames = (n: string) => (read(n).b.length - 44) / (isStereo(n) ? 4 : 2);
  const pairs: [string, string][] = [
    ...['screen', 'strip'].flatMap((k) => SIDES.map((s): [string, string] => [`${k}-snappy-${s}.wav`, `${k}-smooth-${s}.wav`])),
    ...['open', 'close'].map((d): [string, string] => [`dialog-${d}-snappy.wav`, `dialog-${d}-smooth.wav`]),
    ...['open', 'close'].map((d): [string, string] => [`pane-${d}-snappy.wav`, `pane-${d}-smooth.wav`]),
  ];
  for (const [snappy, smooth] of pairs) assert.ok(frames(snappy) < frames(smooth), `${snappy} is ${frames(snappy)} frames against ${frames(smooth)}`);
});

/** The frequency, in Hz, of the strongest bin of a zero-padded FFT of a whole file. */
const strongest = (n: string) => {
  const x = channel(n, 0);
  let size = 1;
  while (size < x.length * 2) size *= 2;
  const re = new Float64Array(size), im = new Float64Array(size);
  x.forEach((v, i) => { re[i] = v; });
  for (let i = 1, j = 0; i < size; i++) {
    let bit = size >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { [re[i], re[j]] = [re[j]!, re[i]!]; }
  }
  for (let len = 2; len <= size; len <<= 1) {
    const w = (-2 * Math.PI) / len;
    for (let i = 0; i < size; i += len) for (let k = 0; k < len / 2; k++) {
      const c = Math.cos(w * k), s = Math.sin(w * k);
      const a = i + k, b = a + len / 2;
      const tr = re[b]! * c - im[b]! * s, ti = re[b]! * s + im[b]! * c;
      re[b] = re[a]! - tr; im[b] = im[a]! - ti; re[a] = re[a]! + tr; im[a] = im[a]! + ti;
    }
  }
  let best = 1;
  for (let i = 1; i < size / 2; i++) if (re[i]! ** 2 + im[i]! ** 2 > re[best]! ** 2 + im[best]! ** 2) best = i;
  return (best * 32000) / size;
};

test('tab-11 is a higher note than tab-0', () => {
  assert.ok(strongest('tab-11.wav') > strongest('tab-0.wav'), `${strongest('tab-11.wav')} Hz against ${strongest('tab-0.wav')} Hz`);
  assert.ok(Math.abs(strongest('tab-0.wav') - 587.33) < 40, `tab-0 is ${strongest('tab-0.wav')} Hz, not near D5`);
});

/* Task 4 (docs/plans/2026-12-14-glass-sounds-plan.md): the map of cues to the instance's slots. These tests share this file with Task 3's. */
const { sounds } = await import('./sounds.ts');
const { glassSounds } = await import('./glass-sounds.ts');
const slotKeys = new Set(sounds.slots.map((s) => s.key));
const glassSlotKeys = sounds.slots.filter((s) => s.key.startsWith('glass.')).map((s) => s.key);
const cueValues = new Set(Object.values(glassSounds.cues));

test('every value of the glass map is a slot\'s key', () => {
  for (const [name, key] of Object.entries(glassSounds.cues)) assert.ok(slotKeys.has(key), `${name} names ${key}, which is no slot`);
});

test('each variant cue maps to the slot carrying the same variant', () => {
  const SLOT_OF: Record<string, string> = { 'react.press': 'press', 'react.land': 'land', 'react.tick': 'tick', 'tab.major': 'tab', 'tab.minor': 'subtab', step: 'step', 'pane.screen': 'screen', 'pane.strip': 'strip', 'dialog.open': 'dialog-open', 'dialog.close': 'dialog-close', 'pane.open': 'pane-open', 'pane.close': 'pane-close', 'fill.text': 'fill-text', 'fill.set': 'fill-set', 'fill.count': 'fill-count', 'card.arm': 'arm' };
  const want = (cue: string, variant: string[]): string => {
    const base = SLOT_OF[cue];
    assert.ok(base, `${cue} has a variant and no slot family here`);
    return `glass.${[base, ...variant].join('-')}`;
  };
  let seen = 0;
  for (const [name, key] of Object.entries(glassSounds.cues)) {
    const [cue, ...variant] = name.split(':');
    if (variant.length === 0) continue;
    seen++;
    assert.equal(key, want(cue!, variant), `${name} maps to ${key}`);
  }
  assert.equal(seen, 4 + 4 + 3 + 12 + 2 + 12 + 4 + 4 + 3 + 3 + 3 + 3 + 4 + 4 + 10 + 3);
});

test('each of the six pane slots is named by its own pane cue', () => {
  for (const d of ['open', 'close']) for (const f of ['smooth', 'snappy', 'still']) {
    assert.ok(glassSlotKeys.includes(`glass.pane-${d}-${f}`), `glass.pane-${d}-${f} is no slot`);
    assert.equal(glassSounds.cues[`pane.${d}:${f}`], `glass.pane-${d}-${f}`);
  }
  assert.equal(glassSounds.cues['pane.open'], undefined);
  assert.equal(glassSounds.cues['pane.close'], undefined);
});

test('every glass slot is some cue\'s value', () => {
  for (const key of glassSlotKeys) assert.ok(cueValues.has(key), `${key} is named by no cue`);
});

test('cuePlay gives a play for every glass cue at a quadrant, the lowest step the glass sends it, the smooth feel and a side', () => {
  // The glass sends react.tick only at steps 1 to 3 (graceTicks), and the map names no step below 1 for it, so it gets step 1; the other stepped cues are named from step 0.
  const at = (cue: string) => (cue === 'react.tick' ? 1 : 0);
  for (const cue of GLASS_CUES) {
    const variant = { quadrant: MAP[0], step: at(cue), feel: 'smooth' as const, side: 'left' as const, flavor: 'sweet' as const };
    assert.notEqual(cuePlay(glassSounds.cues, cue, variant), null, `${cue} plays nothing`);
  }
});

/* The class chords (docs/research/2026-12-15-class-chords/; the owner's decision, 2026-12-15): a press and a landing are one chord gesture per quadrant, not one pentatonic note. */
/** The strikes of each quadrant's chord, in semitones above D4 (293.66 Hz), as the bench plays them. */
const STRIKES: Record<string, number[]> = {
  excitedPositive: [0, 7, 14, 16],
  excitedNegative: [11, 7, 3, -12],
  calmPositive: [0, 4, 9, 14],
  boredNegative: [0, 4, 7, 12, 13],
};
const hzOf = (semi: number) => 293.66 * 2 ** (semi / 12);
/** Two strikes closer than this many semitones are not clean witnesses of each other's file: the filter and the glass's partials smear a pitch about that far. */
const SMEAR = 1.5;
/** The press test's control: E5, two semitones over the press's octave (D5), which no quadrant's first two strikes sit on. */
const PRESS_CONTROL = 12 + 2;
/** The size of one frequency in a whole file, by a Hann-windowed Goertzel filter. */
const bin = (n: string, hz: number) => {
  const x = channel(n, 0);
  const w = (2 * Math.PI * hz) / 32000;
  let re = 0, im = 0;
  x.forEach((v, i) => { const h = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / x.length); re += v * h * Math.cos(w * i); im -= v * h * Math.sin(w * i); });
  return Math.hypot(re, im) / x.length;
};

test('a land file carries its own chord: every strike of its quadrant is stronger in it than in the other quadrants\' files, where that pitch is not struck', () => {
  for (const q of QUADRANTS) for (const other of QUADRANTS.filter((o) => o !== q)) {
    // A pitch within a semitone of one the other file strikes is not a clean witness.
    const clean = STRIKES[q]!.filter((s) => STRIKES[other]!.every((o) => Math.abs(o - s) > SMEAR));
    for (const s of clean) {
      const mine = bin(`land-${q}.wav`, hzOf(s)), theirs = bin(`land-${other}.wav`, hzOf(s));
      assert.ok(mine > 2 * theirs, `land-${q} at ${hzOf(s).toFixed(1)} Hz is ${mine.toFixed(2)} against ${theirs.toFixed(2)} in land-${other}`);
    }
  }
});

test('a land file strikes each of its own pitches exactly: every strike is present, and clearly stronger than the semitone either side of it that is no strike of its own', () => {
  for (const q of QUADRANTS) {
    const n = `land-${q}.wav`;
    for (const s of STRIKES[q]!) {
      const mine = bin(n, hzOf(s));
      // A neighbor a semitone away that the chord itself strikes (Groan's 12 and 13) is judged as its own strike; any other is a control.
      for (const off of [s - 1, s + 1].filter((o) => !STRIKES[q]!.includes(o))) {
        const control = bin(n, hzOf(off));
        assert.ok(mine > 3 * control, `${n} at strike ${s} (${hzOf(s).toFixed(1)} Hz) is ${mine.toFixed(2)} against ${control.toFixed(2)} a semitone off, at ${off} (${hzOf(off).toFixed(1)} Hz)`);
      }
    }
  }
});

test('the Heat landing\'s root falls an octave below D4, and the Hype landing has no such note', () => {
  const low = hzOf(-12);
  assert.ok(bin('land-excitedNegative.wav', low) > 4 * bin('land-excitedPositive.wav', low));
  assert.ok(bin('land-excitedNegative.wav', low) > 4 * bin('land-boredNegative.wav', low));
});

test('a press file carries two struck pitches an octave above D4: the chord\'s first two strikes, and no other quadrant\'s', () => {
  const firstTwo = (q: string) => STRIKES[q]!.slice(0, 2).map((s) => s + 12);
  for (const q of QUADRANTS) {
    const n = `press-${q}.wav`;
    const pair = firstTwo(q);
    const control = bin(n, hzOf(PRESS_CONTROL));
    for (const s of pair) assert.ok(bin(n, hzOf(s)) > 3 * control, `${n} at ${hzOf(s).toFixed(1)} Hz is ${bin(n, hzOf(s)).toFixed(2)} against ${control.toFixed(2)}`);
    for (const other of QUADRANTS.filter((o) => o !== q)) {
      for (const s of firstTwo(other).filter((p) => pair.every((m) => Math.abs(m - p) > SMEAR))) {
        assert.ok(bin(`press-${other}.wav`, hzOf(s)) > 2 * bin(n, hzOf(s)), `${n} has ${hzOf(s).toFixed(1)} Hz, which is ${other}'s`);
      }
    }
  }
});

/* The bench's compressor (docs/research/2026-12-14-glass-sounds/bench.html line 212; the owner's decision of 2026-12-15 on issue #1726: "We should
   probably try to match the bench either way unless we believe this is an improvement"). The port is ui/chromium-compressor/compressor.mjs. The numbers
   pinned below were measured once in Chromium 158 (an OfflineAudioContext at 32,000 Hz through a default DynamicsCompressorNode). */
const { compress } = await import('./chromium-compressor/compressor.mjs') as { compress: (c: Float64Array[], rate: number, o?: { fresh?: boolean }) => Float64Array[] };
const RATE = 32000;
const dB = (x: number) => 20 * Math.log10(x);
/** A 1 kHz sine, `level(t)` its amplitude at second t, for `seconds`. */
const sine = (seconds: number, level: (t: number) => number) => Float64Array.from({ length: seconds * RATE }, (_, i) => level(i / RATE) * Math.sin((2 * Math.PI * 1000 * i) / RATE));
/** The gain, in dB, over the 32 frames from `t`: the peak of the output against the peak of the input. */
const gainAt = (input: Float64Array, output: Float64Array, t: number) => {
  let a = 0, b = 0;
  for (let i = Math.round(t * RATE); i < Math.round(t * RATE) + 32; i++) { a = Math.max(a, Math.abs(input[i]!)); b = Math.max(b, Math.abs(output[i]!)); }
  return dB(b / a);
};
/** The steady gain of the default compressor on a sine of amplitude `A`, in dB, over its last quarter second. */
const steady = (A: number) => { const x = sine(3, () => A); return gainAt(x.subarray(RATE * 3 - 8000), compress([x], RATE)[0]!.subarray(RATE * 3 - 8000), 0) ; };

/** The static curve by its own derivation: the knee's exponent solved from its dB slope at the knee's far end (the analytic derivative, where the port bisects on a finite difference), then Chromium's makeup gain. */
const predicted = (A: number) => {
  const lt = 10 ** (-24 / 20), end = 10 ** (6 / 20);
  const y = (x: number, k: number) => (x < lt ? x : lt + (1 - Math.exp(-k * (x - lt))) / k);
  const slope = (k: number) => (end / y(end, k)) * Math.exp(-k * (end - lt));
  let lo = 0.1, hi = 10000;
  for (let i = 0; i < 200; i++) { const k = Math.sqrt(lo * hi); if (slope(k) < 1 / 12) hi = k; else lo = k; }
  const k = Math.sqrt(lo * hi);
  return dB(y(A, k) / A) + 0.6 * dB(1 / y(1, k));
};

test('compress: a signal under the knee passes at the makeup gain alone, which is Chromium\'s +3.66 dB at the defaults', () => {
  assert.ok(Math.abs(steady(0.01) - 3.66) < 0.05, `${steady(0.01)} dB`);
  assert.ok(Math.abs(steady(0.03) - 3.66) < 0.05, `${steady(0.03)} dB`);
  assert.ok(Math.abs(steady(0.01) - predicted(0.01)) < 0.05, `${steady(0.01)} dB against ${predicted(0.01)}`);
});

test('compress: a loud sine comes out reduced by what the knee and the ratio predict, and by what Chromium did', () => {
  for (const [A, chromium] of [[0.1, 3.55], [0.3, 2.2], [0.5, 0.785], [1, -2.36]] as const) {
    const got = steady(A);
    assert.ok(Math.abs(got - predicted(A)) < 0.1, `${A}: ${got} dB against the curve's ${predicted(A)}`);
    assert.ok(Math.abs(got - chromium) < 0.1, `${A}: ${got} dB against Chromium's ${chromium}`);
  }
  assert.ok(steady(0.5) < steady(0.01) - 2.5, 'a burst well over the threshold is not reduced by 2.5 dB');
});

test('compress: attack has the gain down at the first frames of the burst (found from the undelayed signal, applied without the delay), and release brings it back over a quarter second or so', () => {
  const quiet = 0.01, loud = 0.5;
  const x = sine(4, (t) => (t < 1 ? quiet : t < 1.4 ? loud : quiet));
  const y = compress([x], RATE)[0]!;
  const at = (t: number) => gainAt(x, y, t);
  const rest = at(0.5), down = at(1.2);
  assert.ok(Math.abs(rest - 3.66) < 0.05, `resting gain ${rest}`);
  assert.ok(Math.abs(at(0.99) - rest) < 0.05, 'the gain is moving before the burst');
  assert.ok(Math.abs(at(1.0) - down) < 0.3, `at the burst's first frames the gain is ${at(1.0)}, not near the reduced ${down}`);
  assert.ok(down < rest - 2.5, `the reduced gain ${down} against ${rest}`);
  const back = [1.401, 1.42, 1.45, 1.5, 1.8].map(at);
  for (let i = 1; i < back.length; i++) assert.ok(back[i]! > back[i - 1]!, `release is not rising: ${back}`);
  assert.ok(back[0]! < down + 0.4, `release is instant: ${back[0]}`);
  assert.ok(Math.abs(back[3]! - 3.25) < 0.15, `100 ms into the release the gain is ${back[3]} dB, not the 3.25 dB of a 0.25 s release (a 0.5 s release is 2.46)`);
  assert.ok(Math.abs(back[4]! - rest) < 0.05, `at 400 ms the gain is ${back[4]}, not back to ${rest}`);
});

test('compress: two channels are linked, so a loud side takes the quiet side down with it, and each channel keeps its own signal', () => {
  const loud = sine(3, (t) => (t < 1 ? 0.01 : t < 1.4 ? 0.5 : 0.01)), quiet = sine(3, () => 0.01);
  const [l, r] = compress([loud, quiet], RATE) as [Float64Array, Float64Array];
  assert.ok(Math.abs(gainAt(quiet, r, 1.2) - gainAt(loud, l, 1.2)) < 0.05, 'the channels are not under one gain');
  assert.ok(gainAt(quiet, r, 1.2) < gainAt(quiet, r, 0.5) - 2.5);
  const swapped = compress([quiet, loud], RATE) as [Float64Array, Float64Array];
  assert.ok(Math.abs(gainAt(quiet, swapped[0]!, 1.2) - gainAt(loud, swapped[1]!, 1.2)) < 0.05, 'with the loud side second, the channels are not under one gain');
  assert.ok(gainAt(quiet, swapped[0]!, 1.2) < gainAt(quiet, swapped[0]!, 0.5) - 2.5, 'the detector does not hear the second channel');
  const mono = compress([loud], RATE)[0]!, both = compress([loud, loud], RATE)[0]!;
  assert.deepEqual(Array.from(mono.subarray(30000, 60000)), Array.from(both.subarray(30000, 60000)), 'a mono signal is the same as it twice');
});

test('compress: a fresh node ducks its first milliseconds, which the settled start the files use does not', () => {
  const x = sine(1, () => 0.01);
  const settled = gainAt(x, compress([x], RATE)[0]!, 0.0);
  const fresh = gainAt(x, compress([x], RATE, { fresh: true })[0]!, 0.0);
  assert.ok(Math.abs(settled - 3.66) < 0.05, `${settled}`);
  assert.ok(fresh < settled - 3, `${fresh} against ${settled}`);
});

/** Peaks of four files, from the pre-compression render (the commit before this one) and from Chromium's compressor on that same signal, as ratios in dB to land-excitedPositive. */
const PEAKS_DB: Record<string, { uncompressed: number; bench: number }> = {
  'quiet.wav': { uncompressed: 26.49, bench: 25.86 },
  'dead.wav': { uncompressed: 31.60, bench: 30.96 },
  'tick-2.wav': { uncompressed: 18.67, bench: 18.03 },
};

test('the spread: a landing is closer in level to quiet, dead and a tick than without the compressor, and by what the bench\'s compressor gave', () => {
  const peak = (n: string) => { let top = 0; for (const v of read(n).pcm) top = Math.max(top, Math.abs(v)); return top; };
  for (const [n, want] of Object.entries(PEAKS_DB)) {
    const spread = dB(peak('land-excitedPositive.wav') / peak(n));
    assert.ok(spread < want.uncompressed - 0.4, `land to ${n}: ${spread.toFixed(2)} dB, not at least 0.4 under the uncompressed ${want.uncompressed}`);
    assert.ok(Math.abs(spread - want.bench) < 0.15, `land to ${n}: ${spread.toFixed(2)} dB against the bench's ${want.bench}`);
  }
});

/* Task 6 of docs/plans/2026-12-15-glass-entrances-plan.md: the fill's ticks, the bench's Type voice, levelled against the pane's file. */
const peakDb = (n: string) => { let top = 0; for (const v of read(n).pcm) top = Math.max(top, Math.abs(v)); return 20 * Math.log10(top / 32767); };
const FILL_UNDER: [string, number, number][] = [['fill-text', 4, 17], ['fill-set', 4, 14], ['fill-count', 10, 25]];

test('the fill ticks: each is a mono file, and its peak is the plan\'s number of dB under screen-smooth-right\'s, within 2 dB', () => {
  const pane = peakDb('screen-smooth-right.wav');
  for (const [family, count, under] of FILL_UNDER) for (const i of range(count)) {
    const n = `${family}-${i}.wav`;
    assert.ok(fs.existsSync(path.join(glass, n)), `${n} is missing`);
    assert.equal(read(n).b.readUInt16LE(22), 1, `${n} is not mono`);
    const got = pane - peakDb(n);
    assert.ok(Math.abs(got - under) <= 2, `${n} is ${got.toFixed(2)} dB under the pane, not ${under}`);
  }
});

test('the fill ticks are ticks: each, with its room\'s tail, is under 600 ms', () => {
  const ms = (n: string) => (read(n).b.length - 44) / 2 / 32;
  for (const [family, count] of FILL_UNDER) for (const i of range(count)) assert.ok(ms(`${family}-${i}.wav`) < 600, `${family}-${i} runs ${ms(`${family}-${i}.wav`)} ms`);
});

test('the count ticks climb the pentatonic scale an octave under the tabs\': D6 E6 F#6 A6 B6, then the five an octave up', () => {
  const PENTA = [1174.66, 1318.51, 1479.98, 1760, 1975.53];
  for (const i of range(10)) {
    const want = PENTA[i % 5]! * (i >= 5 ? 2 : 1);
    const got = strongest(`fill-count-${i}.wav`);
    assert.ok(Math.abs(got - want) / want < 0.04, `fill-count-${i} is ${got.toFixed(0)} Hz, not ${want.toFixed(0)} Hz`);
  }
});

test('the fill ticks\' cue names are the engine\'s: fill.text:0..3, fill.set:0..3, fill.count:0..9', () => {
  for (const [kind, count] of [['text', 4], ['set', 4], ['count', 10]] as const) for (const i of range(count)) {
    assert.equal(glassSounds.cues[`fill.${kind}:${i}`], `glass.fill-${kind}-${i}`);
  }
  assert.equal(glassSounds.cues['fill.text:4'], undefined);
  assert.equal(glassSounds.cues['fill.count:10'], undefined);
});

/* The fill ticks' shape (Task 6): where a text tick's band sits, how long a text or set tick rings before its room, and the set tick's noise. */
const FS = 32000;
/** The power spectrum of the first `ms` of a file, by a direct DFT at `step` Hz from `from` to `to`: [hz, power][]. */
const spectrum = (n: string, ms: number, from: number, to: number, step: number): [number, number][] => {
  const x = channel(n, 0), len = Math.min(x.length, Math.round((ms / 1000) * FS)), out: [number, number][] = [];
  for (let hz = from; hz <= to; hz += step) {
    const w = (2 * Math.PI * hz) / FS;
    let re = 0, im = 0;
    for (let i = 0; i < len; i++) { re += x[i]! * Math.cos(w * i); im -= x[i]! * Math.sin(w * i); }
    out.push([hz, re * re + im * im]);
  }
  return out;
};
const centroid = (n: string, ms: number, from: number) => {
  const sp = spectrum(n, ms, from, 12000, 50);
  return sp.reduce((a, [h, p]) => a + h * p, 0) / sp.reduce((a, [, p]) => a + p, 0);
};
/** How long the first burst rings, in ms from the file's start: the first 0.5 ms window after the loudest sample of the first difference (which leaves a set tick's low sine out) whose peak is 40 dB under it, before the room's echo. */
const ringMs = (n: string) => {
  const x = channel(n, 0), win = FS / 2000, d = Array.from(x, (v, i) => (i ? v - x[i - 1]! : 0));
  let top = 0, at = 0;
  d.forEach((v, i) => { if (Math.abs(v) > top) { top = Math.abs(v); at = i; } });
  for (let i = at; i + win < d.length; i += win) {
    let m = 0;
    for (let k = i; k < i + win; k++) m = Math.max(m, Math.abs(d[k]!));
    if (m < top * 0.01) return (i / FS) * 1000;
  }
  return Infinity;
};

test('the text ticks\' bands climb from about 3200 to about 5400 Hz: the four spectral centroids rise, each within 30% of its center', () => {
  const cs = [3200, 3933, 4667, 5400].map((want, i) => {
    const c = centroid(`fill-text-${i}.wav`, 20, 800);
    assert.ok(Math.abs(c - want) / want < 0.3, `fill-text-${i} is centered at ${c.toFixed(0)} Hz, not near ${want} Hz`);
    return c;
  });
  cs.slice(1).forEach((c, i) => assert.ok(c > cs[i]!, `the centroids do not rise: ${cs.map(Math.round)}`));
});

test('a text tick rings about 9 ms and a set tick about 16 ms (the burst, before its room)', () => {
  for (const i of range(4)) { const t = ringMs(`fill-text-${i}.wav`); assert.ok(t >= 4 && t <= 10, `fill-text-${i} rings ${t} ms`); }
  for (const i of range(4)) { const t = ringMs(`fill-set-${i}.wav`); assert.ok(t >= 9 && t <= 18, `fill-set-${i} rings ${t} ms`); }
});

test('a set tick\'s noise sits at about 1500 Hz: after a second difference (which takes out its falling sine), the band 1.1 to 2 kHz has at least six times the power per bin of 350 to 800 Hz', () => {
  const power = (x: number[], from: number, to: number) => {
    let total = 0, bins = 0;
    for (let hz = from; hz <= to; hz += 50, bins++) {
      const w = (2 * Math.PI * hz) / FS;
      let re = 0, im = 0;
      for (let i = 0; i < 640; i++) { re += x[i]! * Math.cos(w * i); im -= x[i]! * Math.sin(w * i); }
      total += re * re + im * im;
    }
    return total / bins;
  };
  for (const i of range(4)) {
    const y = channel(`fill-set-${i}.wav`, 0);
    const d2 = Array.from(y, (v, k) => (k > 1 ? v - 2 * y[k - 1]! + y[k - 2]! : 0));
    const ratio = power(d2, 1100, 2000) / power(d2, 350, 800);
    assert.ok(ratio > 6, `fill-set-${i}: the 1.1 to 2 kHz band is only ${ratio.toFixed(1)} times the 350 to 800 Hz band`);
  }
});
