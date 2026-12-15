/**
 * The event band sounds' script (sounds/event/make.mjs; docs/plans/2026-12-14-event-band-plan.md, Task 5): it is deterministic, so what it writes is byte
 * for byte what is committed, the files are the format the slots expect and under 300 KB, each hit starts on its first strike, the Lurker's has no sub,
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
const NAMES = ['event-open.wav', 'event-latch.wav', 'event-blade.wav', 'event-arrive.wav', 'event-empty.wav', ...CLASSES.map((c) => `event-hit-${c}.wav`)];
const RATE = 32000;
const scratch: string[] = [];
const fresh = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'event-')); scratch.push(d); return d; };
after(() => { for (const d of scratch) fs.rmSync(d, { recursive: true, force: true }); });
const run = (out: string) => execFileSync(process.execPath, [path.join(dir, 'make.mjs'), out]);
const pcmOf = (name: string) => { const b = fs.readFileSync(path.join(dir, name)); return new Int16Array(b.buffer.slice(b.byteOffset + 44, b.byteOffset + b.length)); };
const peakOf = (pcm: Int16Array, from = 0, to = pcm.length) => { let t = 0; for (let i = from; i < Math.min(to, pcm.length); i++) t = Math.max(t, Math.abs(pcm[i]!)); return t; };

test('the script writes the eleven files, byte for byte the committed ones, and the same again on a second run', () => {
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

test('the hits start on the first strike: the file is loud inside 20 ms, except the Lurker\'s, which has no sub and starts softer than its steel rings', () => {
  for (const c of CLASSES.filter((k) => k !== 'lurker')) {
    const pcm = pcmOf(`event-hit-${c}.wav`);
    assert.ok(peakOf(pcm, 0, Math.round(0.02 * RATE)) > 0.1 * peakOf(pcm), `event-hit-${c}.wav is not on its hit at 0`);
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

test('the Lurker has no sub: near 32 Hz, where the others\' subs have fallen to by 0.4 s, it holds under a third of what the Face does', () => {
  const face = strengthAt(pcmOf('event-hit-face.wav'), 32, 0.4, 0.9);
  const lurker = strengthAt(pcmOf('event-hit-lurker.wav'), 32, 0.4, 0.9);
  assert.ok(face > 0, 'the Face has a sub');
  assert.ok(lurker < 0.3 * face, `${lurker} against ${face}`);
});

test('the arrival is air falling in pitch: its zero crossings are fewer near the end than near the start', () => {
  const pcm = pcmOf('event-arrive.wav');
  assert.ok(crossings(pcm, 0.18, 0.26) < 0.8 * crossings(pcm, 0.05, 0.12), `${crossings(pcm, 0.18, 0.26)} late against ${crossings(pcm, 0.05, 0.12)} early`);
});

test('the empty ring is the longest low sound: at least 2 s, and the open sound is shorter than it', () => {
  assert.ok(pcmOf('event-empty.wav').length > 2 * RATE);
  assert.ok(pcmOf('event-open.wav').length < pcmOf('event-empty.wav').length);
});
