/**
 * Tune It Out's generated sounds (the plan's Task 10): the hiss and the three placeholder channels' sounds are made in the page as WAV bytes the mixer decodes, so no file ships.
 * Pure, no DOM. Each test names the defect it is for.
 *
 *   node --experimental-strip-types --no-warnings=ExperimentalWarning --test instances/divided-world/ui/tune-it-out/audio.test.ts
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { barsBytes, cardBytes, hissBytes, RATE, wav, weatherBytes } from './audio.ts';

const view = (b: ArrayBuffer) => new DataView(b);
const text = (b: ArrayBuffer, at: number, n: number) => String.fromCharCode(...new Uint8Array(b, at, n));
/** The samples of a 16-bit mono WAV, as -1 to 1. */
const samplesOf = (b: ArrayBuffer): number[] => Array.from({ length: (b.byteLength - 44) / 2 }, (_, i) => view(b).getInt16(44 + i * 2, true) / 32768);

test('a WAV is a RIFF header, one mono 16-bit PCM chunk at the rate asked, and the samples clipped into range', () => {
  const b = wav(Float32Array.from([0, 0.5, -0.5, 2, -2]), 8000);
  assert.equal(b.byteLength, 44 + 10);
  assert.deepEqual([text(b, 0, 4), text(b, 8, 4), text(b, 12, 4), text(b, 36, 4)], ['RIFF', 'WAVE', 'fmt ', 'data']);
  assert.equal(view(b).getUint32(4, true), b.byteLength - 8);
  assert.deepEqual([view(b).getUint16(20, true), view(b).getUint16(22, true), view(b).getUint32(24, true), view(b).getUint16(34, true), view(b).getUint32(40, true)], [1, 1, 8000, 16, 10]);
  assert.deepEqual(samplesOf(b).map((v) => Math.round(v * 100) / 100), [0, 0.5, -0.5, 1, -1]);
});

test('the hiss is noise, not silence or a tone: about two seconds, both signs, level, and the same each time it is made', () => {
  const s = samplesOf(hissBytes());
  assert.ok(s.length >= RATE * 1.5, `${s.length} samples is too short to loop unheard`);
  const mean = s.reduce((a, v) => a + v, 0) / s.length;
  const rms = Math.sqrt(s.reduce((a, v) => a + v * v, 0) / s.length);
  assert.ok(Math.abs(mean) < 0.02, `a hiss with a mean of ${mean} thumps`);
  assert.ok(rms > 0.1 && rms < 0.6, `the hiss's loudness ${rms}`);
  assert.ok(s.every((v) => Math.abs(v) <= 1));
  let flips = 0;
  for (let i = 1; i < s.length; i++) if ((s[i]! < 0) !== (s[i - 1]! < 0)) flips += 1;
  assert.ok(flips > s.length / 4, 'it crosses zero as noise does');
  assert.deepEqual(samplesOf(hissBytes()), s);
});

test('the placeholder channels\' loops close without a click: a whole number of cycles, so the end meets the start', () => {
  for (const [name, bytes] of [['bars', barsBytes], ['weather', weatherBytes]] as const) {
    const s = samplesOf(bytes());
    assert.equal(s.length, RATE, `${name} loops in a second`);
    const step = Math.max(...s.slice(1).map((v, i) => Math.abs(v - s[i]!)));
    assert.ok(Math.abs(s[0]! - s.at(-1)!) <= step * 1.01, `${name}'s seam jumps ${Math.abs(s[0]! - s.at(-1)!)} against a step of ${step}`);
    assert.ok(Math.max(...s.map(Math.abs)) > 0.3, `${name} is audible`);
  }
});

test('the test card beeps once a loop and is silent for the rest of it, its beep eased in and out', () => {
  const s = samplesOf(cardBytes());
  assert.equal(s.length, RATE);
  assert.ok(Math.max(...s.slice(0, RATE * 0.2).map(Math.abs)) > 0.3, 'the beep');
  assert.equal(Math.max(...s.slice(Math.floor(RATE * 0.25)).map(Math.abs)), 0, 'then nothing');
  assert.ok(Math.abs(s[0]!) < 0.05 && Math.abs(s[Math.floor(RATE * 0.2) - 1]!) < 0.1, 'no step at either end of the beep');
});
