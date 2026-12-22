/**
 * Acceptance, Task 3: the score played back, proved (docs/plans/2026-12-21-effects-deck-plan.md).
 * A real headless camera films a data: page that starts a 1 kHz tone, and renderScore writes what the page played.
 */
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { renderScore } from './render-score.mjs';
import { openCamera } from '../hype/camera.mjs';

type Wav = { format: number; channels: number; rate: number; bits: number; frames: number; samples: Int16Array };
function readWav(file: string): Wav {
  const b = readFileSync(file);
  assert.equal(b.toString('ascii', 0, 4), 'RIFF', 'a RIFF file');
  assert.equal(b.toString('ascii', 8, 12), 'WAVE');
  let at = 12, fmt: Buffer | null = null, data: Buffer | null = null;
  while (at + 8 <= b.length) {
    const id = b.toString('ascii', at, at + 4), size = b.readUInt32LE(at + 4);
    if (id === 'fmt ') fmt = b.subarray(at + 8, at + 8 + size);
    if (id === 'data') { data = b.subarray(at + 8, Math.min(b.length, at + 8 + size)); break; }
    at += 8 + size + (size % 2);
  }
  assert.ok(fmt && data, 'a fmt chunk and a data chunk');
  const channels = fmt.readUInt16LE(2), bits = fmt.readUInt16LE(14);
  const samples = new Int16Array(data.buffer.slice(data.byteOffset, data.byteOffset + data.length - (data.length % 2)));
  return { format: fmt.readUInt16LE(0), channels, rate: fmt.readUInt32LE(4), bits, frames: Math.floor(data.length / (2 * channels)), samples };
}

const PAGE = `<!doctype html><title>score proof</title><body>proof<script>
const ctx = new AudioContext();
const buf = ctx.createBuffer(1, Math.round(ctx.sampleRate * 0.1), ctx.sampleRate);
const d = buf.getChannelData(0);
for (let i = 0; i < d.length; i++) d[i] = Math.sin(2 * Math.PI * 1000 * i / ctx.sampleRate);
// go(at): starts the tone at page time at (seconds), through a gain ramped from 0 to 0.5 over 0.05 s from at.
window.go = (at) => setTimeout(() => {
  const src = ctx.createBufferSource(); src.buffer = buf;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, ctx.currentTime);
  g.gain.linearRampToValueAtTime(0.5, ctx.currentTime + 0.05);
  src.connect(g); g.connect(ctx.destination);
  src.start();
}, Math.max(0, at * 1000 - performance.now()));
</script>`;

test('renderScore writes a RIFF WAV, 16-bit PCM, 2 channels, 48,000 Hz, exactly round(length * 48000) frames', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'kb-score-'));
  for (const length of [1.5, 0.333]) {
    const out = join(dir, `silent-${length}.wav`);
    await renderScore({ zero: 0, events: [] }, { length, out });
    const w = readWav(out);
    assert.equal(w.format, 1, 'PCM');
    assert.equal(w.channels, 2);
    assert.equal(w.rate, 48000);
    assert.equal(w.bits, 16);
    assert.equal(w.frames, Math.round(length * 48000));
  }
});

test('the proof: a tone the page starts a second after the mark is in the WAV a second after its start, at its peak of 0.5', { timeout: 110_000 }, async () => {
  const cam = await openCamera({ url: 'data:text/html,' + encodeURIComponent(PAGE), css: { width: 320, height: 240 }, scale: 1, fps: 60, score: true } as any);
  try {
    assert.equal(typeof (cam as any).score, 'function', 'the camera has score()');
    assert.equal(typeof (cam as any).markScore, 'function', 'the camera has markScore()');
    await cam.freeze();
    await (cam as any).markScore();
    const zero = ((await cam.evaluate('performance.now()')) as number) / 1000;
    await cam.evaluate(`window.go(${zero + 1})`);
    for (let i = 0; i < 120; i++) await cam.frame(true);
    const score = await (cam as any).score();
    assert.equal(typeof score.zero, 'number');
    assert.ok(Math.abs(score.zero - zero) <= 0.001, `markScore set zero to ${score.zero}, the page's performance.now() / 1000 at the call was ${zero}`);
    assert.ok(Array.isArray(score.events) && score.events.length > 0, 'the page\'s sound was written down');
    const dir = mkdtempSync(join(tmpdir(), 'kb-score-'));
    const out = join(dir, 'proof.wav');
    await renderScore(score, { length: 2, out });
    const w = readWav(out);
    assert.equal(w.frames, 96000);
    assert.equal(w.channels, 2);
    let first = -1, peak = 0;
    for (let f = 0; f < w.frames; f++) {
      const v = Math.max(Math.abs(w.samples[f * 2]!), Math.abs(w.samples[f * 2 + 1]!)) / 32768;
      if (first < 0 && v > 0.01) first = f;
      if (v > peak) peak = v;
    }
    assert.ok(first >= 0, 'the WAV holds no sound above -40 dBFS');
    const onset = first / 48000;
    // The tone starts 1 s after the mark; the first sample above -40 dBFS comes 1.17 ms into the gain's ramp (10 * t * sin(2 pi 1000 t) >= 0.01).
    assert.ok(Math.abs(onset - 1.0012) <= 0.001, `the first sample above -40 dBFS is at ${onset.toFixed(4)} s, expected 1.0012 s ± 1 ms`);
    assert.ok(Math.abs(peak - 0.5) <= 0.02, `the peak is ${peak.toFixed(3)}, expected 0.5 ± 0.02`);
  } finally {
    await cam.close();
  }
});
