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
const glass = path.join(here, 'sounds', 'glass');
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
  'toggle-on', 'toggle-off', 'toast', 'refusal',
  ...range(12).map((i) => `tab-${i}`), 'subtab-0', 'subtab-1', ...range(12).map((i) => `step-${i}`), ...range(3, 1).map((i) => `tick-${i}`),
  ...QUADRANTS.map((q) => `land-${q}`),
  ...['screen', 'strip'].flatMap((k) => FEELS.flatMap((f) => SIDES.map((s) => `${k}-${f}-${s}`))),
  ...['open', 'close'].flatMap((d) => FEELS.map((f) => `dialog-${d}-${f}`)), 'dialog-open-still', 'dialog-close-still',
  'menu-open', 'menu-back',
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

test('the mix: the loudest file but menu-open peaks at -1 dBFS, and so does menu-open', () => {
  const want = Math.round(32767 * 10 ** (-1 / 20));
  const peak = (n: string) => { let top = 0; for (const v of read(n).pcm) top = Math.max(top, Math.abs(v)); return top; };
  const others = Math.max(...NAMES.filter((n) => n !== 'menu-open.wav').map(peak));
  assert.ok(Math.abs(others - want) <= 2, `the loudest file is ${others}, not ${want}`);
  assert.ok(Math.abs(peak('menu-open.wav') - want) <= 2, `menu-open is ${peak('menu-open.wav')}, not ${want}`);
});

test('each Snappy is shorter than its Smooth', () => {
  const frames = (n: string) => (read(n).b.length - 44) / (isStereo(n) ? 4 : 2);
  const pairs: [string, string][] = [
    ...['screen', 'strip'].flatMap((k) => SIDES.map((s): [string, string] => [`${k}-snappy-${s}.wav`, `${k}-smooth-${s}.wav`])),
    ...['open', 'close'].map((d): [string, string] => [`dialog-${d}-snappy.wav`, `dialog-${d}-smooth.wav`]),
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
  const SLOT_OF: Record<string, string> = { 'react.press': 'press', 'react.land': 'land', 'react.tick': 'tick', 'tab.major': 'tab', 'tab.minor': 'subtab', step: 'step', 'pane.screen': 'screen', 'pane.strip': 'strip', 'dialog.open': 'dialog-open', 'dialog.close': 'dialog-close' };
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
  assert.equal(seen, 4 + 4 + 3 + 12 + 2 + 12 + 4 + 4 + 3 + 3);
});

test('every glass slot is some cue\'s value', () => {
  for (const key of glassSlotKeys) assert.ok(cueValues.has(key), `${key} is named by no cue`);
});

test('cuePlay gives a play for every glass cue at a quadrant, the lowest step the glass sends it, the smooth feel and a side', () => {
  // The glass sends react.tick only at steps 1 to 3 (graceTicks), and the map names no step below 1 for it, so it gets step 1; the other stepped cues are named from step 0.
  const at = (cue: string) => (cue === 'react.tick' ? 1 : 0);
  for (const cue of GLASS_CUES) {
    const variant = { quadrant: MAP[0], step: at(cue), feel: 'smooth' as const, side: 'left' as const };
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
