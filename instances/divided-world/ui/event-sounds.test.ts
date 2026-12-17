/**
 * The event band sounds' script (sounds/event/make.mjs; docs/plans/2026-12-14-event-band-plan.md, Task 5): it is deterministic, so what it writes is byte
 * for byte what is committed, the files are the format the slots expect and under 300 KB, each hit starts on its first strike and has its chord a beat after the last, the classes' hits differ, the Lurker's has no sub,
 * and every file ends in a tail under -60 dB.
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const dir = path.join(here, 'sounds', 'event');
const CLASSES = ['face', 'heel', 'jabroni', 'technician', 'tweener', 'lurker'];
/** The six classes' hits and the debut's, which a hit with no class takes (docs/plans/2026-12-15-debut-band-plan.md, Task 6). */
const HITS = [...CLASSES, 'debut'];
/** The move band's six hits (docs/plans/2026-12-17-move-band-design.md, section 6), written by the same script. */
const MOVE_HITS = ['land', 'met', 'drain', 'struck', 'short', 'handover'].map((s) => `move-${s}`);
const NAMES = ['event-open.wav', 'event-latch.wav', 'event-blade.wav', 'event-arrive.wav', 'event-empty.wav', ...HITS.map((c) => `event-hit-${c}.wav`), ...MOVE_HITS.map((c) => `event-hit-${c}.wav`)];
const RATE = 32000;
const scratch: string[] = [];
const fresh = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'event-')); scratch.push(d); return d; };
after(() => { for (const d of scratch) fs.rmSync(d, { recursive: true, force: true }); });
const run = (out: string) => execFileSync(process.execPath, [path.join(dir, 'make.mjs'), out]);
const pcmOf = (name: string) => { const b = fs.readFileSync(path.join(dir, name)); return new Int16Array(b.buffer.slice(b.byteOffset + 44, b.byteOffset + b.length)); };
const peakOf = (pcm: Int16Array, from = 0, to = pcm.length) => { let t = 0; for (let i = from; i < Math.min(to, pcm.length); i++) t = Math.max(t, Math.abs(pcm[i]!)); return t; };

test('the script writes the eighteen files, byte for byte the committed ones, and the same again on a second run', () => {
  const a = fresh();
  const b = fresh();
  run(a);
  run(b);
  assert.deepEqual(fs.readdirSync(a).sort(), [...NAMES].sort());
  for (const n of NAMES) {
    const made = fs.readFileSync(path.join(a, n));
    assert.ok(made.equals(fs.readFileSync(path.join(dir, n))), `${n} is not what make.mjs writes (run it and commit the files)`);
    assert.ok(made.equals(fs.readFileSync(path.join(b, n))), `${n} differs between two runs`);
  }
});

test('every file is a mono 32,000 Hz 16-bit WAV under 300 KB, with a header that tells its own length', () => {
  for (const n of NAMES) {
    const b = fs.readFileSync(path.join(dir, n));
    assert.deepEqual([b.toString('latin1', 0, 4), b.toString('latin1', 8, 12), b.toString('latin1', 36, 40)], ['RIFF', 'WAVE', 'data'], n);
    assert.deepEqual([b.readUInt16LE(20), b.readUInt16LE(22), b.readUInt32LE(24), b.readUInt16LE(34)], [1, 1, RATE, 16], n);
    assert.equal(b.readUInt32LE(40), b.length - 44, n);
    assert.ok(b.length < 300 * 1024, `${n} is ${b.length} bytes`);
  }
});

test('the loudest file peaks at -1 dBFS and none is silent', () => {
  const top = Math.max(...NAMES.map((n) => peakOf(pcmOf(n))));
  assert.ok(Math.abs(20 * Math.log10(top / 32767) + 1) < 0.01, `${20 * Math.log10(top / 32767)} dBFS`);
  for (const n of NAMES) assert.ok(peakOf(pcmOf(n)) > 1000, n);
});

test('every file ends in a tail under -60 dB of its own peak, and the file is cut where it falls under', () => {
  for (const n of NAMES) {
    const pcm = pcmOf(n);
    const peak = peakOf(pcm);
    const floor = peak * 10 ** (-60 / 20);
    const tail = peakOf(pcm, pcm.length - Math.round(0.01 * RATE));
    assert.ok(tail <= floor + 1, `${n} ends at ${tail} against a floor of ${floor}`);
    /* Cut at -60 dB, not long after: 0.2 s before the end there is still sound above the floor, as the 10 ms fade moves only the very end. */
    assert.ok(peakOf(pcm, pcm.length - Math.round(0.2 * RATE), pcm.length - Math.round(0.01 * RATE)) > floor, `${n} runs on in silence`);
  }
});

/** Zero crossings a second over a window: the pitch of what a low sub or a high air is made of. */
const crossings = (pcm: Int16Array, from: number, to: number) => { let n = 0; for (let i = Math.round(from * RATE) + 1; i < Math.round(to * RATE); i++) if ((pcm[i - 1]! < 0) !== (pcm[i]! < 0)) n++; return n / (to - from); };

/** The strength of one frequency in a window (Goertzel): how much of a pitch a sound holds. */
const strengthAt = (pcm: Int16Array, hzWanted: number, from: number, to: number) => {
  let re = 0, im = 0;
  for (let i = Math.round(from * RATE); i < Math.round(to * RATE); i++) { const a = (2 * Math.PI * hzWanted * i) / RATE; re += (pcm[i]! / 32767) * Math.cos(a); im += (pcm[i]! / 32767) * Math.sin(a); }
  return Math.hypot(re, im);
};

test('every hit starts on its first strike: the loudest of the first 50 ms is near the loudest of the first 150 ms, the Lurker\'s too', () => {
  for (const c of HITS) {
    const pcm = pcmOf(`event-hit-${c}.wav`);
    const start = peakOf(pcm, 0, Math.round(0.05 * RATE));
    const early = peakOf(pcm, 0, Math.round(0.15 * RATE));
    assert.ok(start > 0.5 * early, `event-hit-${c}.wav: ${start} in its first 50 ms against ${early} in its first 150 ms`);
  }
});

/** The mean strength over a band of pitches, sampled every 4 Hz. */
const bandStrength = (pcm: Int16Array, lo: number, hi: number, from: number, to: number) => {
  let sum = 0, n = 0;
  for (let h = lo; h <= hi; h += 4) { sum += strengthAt(pcm, h, from, to); n++; }
  return sum / n;
};

test('the Lurker has no sub: from 0.3 s on, where the others\' subs run down through 60 to 30 Hz, its 28-60 Hz holds well under its own 80-120 Hz, which the Face\'s does not', () => {
  const ratio = (name: string) => { const pcm = pcmOf(name); return bandStrength(pcm, 28, 60, 0.3, 0.9) / bandStrength(pcm, 80, 120, 0.3, 0.9); };
  assert.ok(ratio('event-hit-face.wav') > 0.65, `the Face has a sub: ${ratio('event-hit-face.wav')}`);
  assert.ok(ratio('event-hit-lurker.wav') < 0.65, `${ratio('event-hit-lurker.wav')} of its neighbors above`);
});

/** The hit's shapes as make.mjs sets them (design section 7): the beat's gap, the beat of the last strike, and the chord's tones in semitones. */
const SHAPES: Record<string, { gap: number; last: number; tones: number[] }> = {
  face: { gap: 1, last: 3, tones: [0, 4, 7, 14] },
  heel: { gap: 1.1, last: 3.2, tones: [0, 3, 7, 11] },
  jabroni: { gap: 0.85, last: 3.7, tones: [0, 1, 4, 7] },
  technician: { gap: 0.8, last: 3, tones: [0, 4, 9, 14] },
  tweener: { gap: 1.15, last: 2, tones: [0, 4, 10, 15] },
  lurker: { gap: 1.5, last: 3.4, tones: [0, 4, 8] },
  debut: { gap: 1.1, last: 2.2, tones: [0, 7, 12] },
};
const BEAT = 0.055 * 1.7;
const PANE = [1, 2.32, 4.25, 6.63, 9.38];

/** How much the glass pane's partials of the chord's tones rise across a moment: the most any of them gains, 20 ms after against 20 ms before. */
const rise = (pcm: Int16Array, shape: { tones: number[] }, at: number) => {
  let best = 0;
  for (const tone of shape.tones) for (const ratio of PANE) {
    const f = 146.83 * 2 ** ((tone + 12) / 12) * ratio;
    if (f >= RATE / 2) continue;
    best = Math.max(best, strengthAt(pcm, f, at, at + 0.02) / (strengthAt(pcm, f, at - 0.02, at) + 0.02));
  }
  return best;
};

test('each hit\'s glass chord arrives one beat after its last strike: a partial of the chord rises then', () => {
  for (const c of HITS) {
    const shape = SHAPES[c]!;
    const pcm = pcmOf(`event-hit-${c}.wav`);
    const at = (shape.last + 1) * BEAT * shape.gap;
    assert.ok(rise(pcm, shape, at) > 2.5, `event-hit-${c}.wav: its chord does not arrive at ${at} s (${rise(pcm, shape, at)})`);
  }
});

test('each class\'s hit is a file of its own: no two run the same length, give or take the noise\'s 100 samples', () => {
  for (let i = 0; i < HITS.length; i++) for (let j = i + 1; j < HITS.length; j++) {
    const [a, b] = [HITS[i]!, HITS[j]!].map((c) => pcmOf(`event-hit-${c}.wav`).length);
    assert.ok(Math.abs(a! - b!) > 100, `${HITS[i]} and ${HITS[j]} run ${a} and ${b} samples`);
  }
});

test('the arrival is air falling in pitch: its zero crossings are fewer near the end than near the start', () => {
  const pcm = pcmOf('event-arrive.wav');
  assert.ok(crossings(pcm, 0.18, 0.26) < 0.8 * crossings(pcm, 0.05, 0.12), `${crossings(pcm, 0.18, 0.26)} late against ${crossings(pcm, 0.05, 0.12)} early`);
});

test('the empty ring is the longest low sound: at least 2 s, and the open sound is shorter than it', () => {
  assert.ok(pcmOf('event-empty.wav').length > 2 * RATE);
  assert.ok(pcmOf('event-open.wav').length < pcmOf('event-empty.wav').length);
});
