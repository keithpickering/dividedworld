/**
 * The play landing's sounds (sounds/landing/make.mjs; docs/plans/2026-12-16-play-landing-plan.md, Task 8): the script is deterministic, so what it writes is byte for
 * byte what is committed; the eight files are the format the slots expect and under 300 KB; each hit's first strike is at 0; the three flavors' hits differ; the
 * face-down card's hit is a thump and a click with no pitched strike; and the instance names the eight slots, on the game bus, each hit inked in its flavor's color.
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
const dir = path.join(here, 'sounds', 'landing');
const FLAVORS = ['sweet', 'salty', 'pepperoni', 'back'] as const;
const NAMES = [...FLAVORS.map((f) => `landing-throw-${f}.wav`), ...FLAVORS.map((f) => `landing-hit-${f}.wav`)];
const RATE = 32000;
const scratch: string[] = [];
const fresh = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'landing-')); scratch.push(d); return d; };
after(() => { for (const d of scratch) fs.rmSync(d, { recursive: true, force: true }); });
const run = (out: string) => execFileSync(process.execPath, [path.join(dir, 'make.mjs'), out]);
const pcmOf = (name: string) => { const b = fs.readFileSync(path.join(dir, name)); return new Int16Array(b.buffer.slice(b.byteOffset + 44, b.byteOffset + b.length)); };
const peakOf = (pcm: Int16Array, from = 0, to = pcm.length) => { let t = 0; for (let i = from; i < Math.min(to, pcm.length); i++) t = Math.max(t, Math.abs(pcm[i]!)); return t; };

test('the script writes the eight files, byte for byte the committed ones, and the same again on a second run', () => {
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
    assert.ok(peakOf(pcmOf(n)) > 500, `${n} is silent`);
  }
});

test('every hit starts on its first strike: the loudest of the first 50 ms is near the loudest of the first 150 ms', () => {
  for (const f of FLAVORS) {
    const pcm = pcmOf(`landing-hit-${f}.wav`);
    const start = peakOf(pcm, 0, Math.round(0.05 * RATE));
    const early = peakOf(pcm, 0, Math.round(0.15 * RATE));
    assert.ok(start > 0.5 * early, `landing-hit-${f}.wav: ${start} in its first 50 ms against ${early} in its first 150 ms`);
  }
});

test('the three flavors\' hits are three different sounds', () => {
  const [a, b, c] = (['sweet', 'salty', 'pepperoni'] as const).map((f) => fs.readFileSync(path.join(dir, `landing-hit-${f}.wav`)));
  assert.ok(!a!.equals(b!) && !a!.equals(c!) && !b!.equals(c!));
  for (const [x, y] of [[a, b], [a, c], [b, c]] as const) assert.ok(Math.abs(x!.length - y!.length) > 200, `two hits run ${x!.length} and ${y!.length} bytes`);
});

/** The mean strength (Goertzel) of the pitches from `lo` to `hi` every 40 Hz over a window, per second of window. */
const strengthAbove = (pcm: Int16Array, lo: number, hi: number, from: number, to: number) => {
  const a = Math.round(from * RATE), z = Math.min(pcm.length, Math.round(to * RATE));
  let sum = 0, n = 0;
  for (let h = lo; h <= hi; h += 40) {
    let re = 0, im = 0;
    for (let i = a; i < z; i++) { const w = (2 * Math.PI * h * i) / RATE; re += (pcm[i]! / 32767) * Math.cos(w); im += (pcm[i]! / 32767) * Math.sin(w); }
    sum += Math.hypot(re, im); n++;
  }
  return sum / n / (z - a);
};

test('the face-down card\'s hit has no pitched strike: above 400 Hz it is a click and the room\'s fading echoes of it; the flavors\' hits ring on', () => {
  const quiet = (name: string) => {
    const pcm = pcmOf(name);
    return { click: strengthAbove(pcm, 400, 4000, 0, 0.06), mid: strengthAbove(pcm, 400, 4000, 0.15, 0.35), late: strengthAbove(pcm, 400, 4000, 0.35, 0.9) };
  };
  const back = quiet('landing-hit-back.wav');
  assert.ok(back.click > 0, 'no click');
  /* The room repeats the click at 83 and 127 ms, a quarter as loud each time: from 0.15 s on under a third of the click is left, and from 0.35 s under a twentieth. */
  assert.ok(back.mid < back.click / 3, `0.15-0.35 s holds ${back.mid} above 400 Hz against a click of ${back.click}`);
  assert.ok(back.late < back.click / 20, `0.35-0.9 s holds ${back.late} against a click of ${back.click}`);
  for (const f of ['sweet', 'salty', 'pepperoni']) {
    const hit = quiet(`landing-hit-${f}.wav`);
    assert.ok(hit.late > back.click / 5, `${f} has no pitched strike after 0.35 s`);
    assert.ok(!(hit.mid < back.click / 3), `${f} is as quiet as a click from 0.15 s to 0.35 s`);
  }
});

test('each throw is air alone: 300 ms of it and the room\'s tail, with its peak inside the 300 ms, quieter than any hit, and the face-down card\'s is salty\'s at half the level', () => {
  const hitPeak = Math.min(...['sweet', 'salty', 'pepperoni'].map((f) => peakOf(pcmOf(`landing-hit-${f}.wav`))));
  for (const f of FLAVORS) {
    const pcm = pcmOf(`landing-throw-${f}.wav`);
    assert.ok(pcm.length > 0.3 * RATE && pcm.length < 1.5 * RATE, `landing-throw-${f}.wav runs ${pcm.length} samples`);
    assert.ok(peakOf(pcm, 0, Math.round(0.33 * RATE)) === peakOf(pcm), `landing-throw-${f}.wav peaks after its air`);
    assert.ok(peakOf(pcm) < hitPeak, `landing-throw-${f}.wav is louder than a hit`);
  }
  assert.ok(peakOf(pcmOf('landing-throw-back.wav')) < 0.7 * peakOf(pcmOf('landing-throw-salty.wav')));
});

test('the instance names the eight slots, on the game bus, each hit inked in its flavor\'s color', async () => {
  const { sounds } = await import('./sounds.ts');
  const { landing, PEPPERONI_INK } = await import('./landing-sounds.ts');
  const ink: Record<string, string> = { sweet: 'var(--kb-glass-sweet)', salty: 'var(--kb-glass-salty)', pepperoni: PEPPERONI_INK, back: 'var(--kb-glass-caption-ink)' };
  const captions: Record<string, string> = { sweet: 'A sweet card lands', salty: 'A salty card lands', pepperoni: 'A pepperoni card lands', back: 'A card lands face down' };
  assert.equal(PEPPERONI_INK, '#d24a2c');
  for (const f of FLAVORS) {
    assert.equal(landing.throws[f], `landing.throw-${f}`);
    assert.equal(landing.hits[f], `landing.hit-${f}`);
    const hit = sounds.slots.find((s) => s.key === `landing.hit-${f}`)!;
    const thrown = sounds.slots.find((s) => s.key === `landing.throw-${f}`)!;
    assert.ok(hit && thrown, `the slots for ${f}`);
    for (const s of [hit, thrown]) { assert.equal(s.bus, 'game'); assert.equal(s.captionKind, 'incidental'); }
    assert.equal(hit.src, `vite-url:./sounds/landing/landing-hit-${f}.wav`);
    assert.equal(thrown.src, `vite-url:./sounds/landing/landing-throw-${f}.wav`);
    assert.equal(hit.caption, captions[f]);
    assert.equal(hit.ink, ink[f]);
    assert.equal(thrown.caption, 'A card is thrown');
    assert.ok(Math.abs((thrown.gain ?? 0) - 1) < 1e-9, `a throw is played as made, at ${thrown.gain}: the air keeps the bench's level under the hit`);
    assert.equal(thrown.ink, 'var(--kb-glass-caption-ink)');
  }
  assert.match(fs.readFileSync(path.join(here, 'index.ts'), 'utf8'), /^\s*landing,$/m);
});
