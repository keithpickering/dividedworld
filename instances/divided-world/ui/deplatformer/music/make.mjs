/**
 * Writes Deplatformer's tune and star fanfare (docs/plans/2027-01-01-deplatformer-plan.md, Task 6): deplatformer.mp3 and deplatformer-star.mp3, 96 kbps stereo, into ui/sounds/music/.
 *
 *   node instances/divided-world/ui/deplatformer/music/make.mjs [output folder]     (needs Chromium, python3 with numpy, ffmpeg with libmp3lame)
 *
 * The folder is copied to a temporary one, where make-band.py cuts the band from takes/, and music.js plays song.js on it into an OfflineAudioContext in headless Chromium.
 * The tune is its opening, one whole round and the first bar of the round again; it loops from one bar into the first round to its end, so the loop is one round long and holds every
 * ringing tail. The seam is baked in as docs/research/2026-12-19-adflock-toys/music/cut.py bakes it, the end crossfading into what comes just before the loop's start, but evenly and
 * not at equal power: the two are the same bar a round apart, and would swell. Both are 20 ms early, so no downbeat is in the fade. It prints what it wrote, and sounds.ts's `loopFrom` is the tune's.
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const RATE = 44100;
/** Where the song starts in a render: music.js's `record` starts it here, and the fanfare is asked for at the same. */
const START = 0.05;
const SEAM = 0.02;
/** The tune sits under the game's noises: the bench's UNDER, which `record` does not set. */
const UNDER = 0.5;

/**
 * The tune's channels cut from a render: from the song's start (`start` seconds) to one `round` past the loop's start, which is `lead` seconds into the song, less `seam`.
 * The last `seam` crossfades into what comes just before the loop's start, so the wrap is continuous. `loopFrom` is in samples of the cut.
 * @param {Float32Array[]} channels
 * @param {{ rate: number, start: number, lead: number, round: number, seam: number }} o
 */
export function cutTune(channels, { rate, start, lead, round, seam }) {
  const from = Math.round(start * rate), a = Math.round((start + lead - seam) * rate), end = a + Math.round(round * rate), f = Math.round(seam * rate);
  const cut = channels.map((x) => {
    const y = x.slice(from, end);
    for (let i = 0; i < f; i++) {
      const t = i / (f - 1);
      y[y.length - f + i] = x[end - f + i] * (1 - t) + x[a - f + i] * t;
    }
    return y;
  });
  return { channels: cut, loopFrom: a - from };
}

/**
 * The fanfare's channels cut from a render: from the song's start to the last sample at or over `floor`, then `fade` seconds that fade to nothing.
 * @param {Float32Array[]} channels
 * @param {{ rate: number, start: number, floor: number, fade: number }} o
 */
export function cutFanfare(channels, { rate, start, floor, fade }) {
  const from = Math.round(start * rate), f = Math.round(fade * rate);
  let last = from;
  for (const x of channels) for (let i = x.length - 1; i > last; i--) if (Math.abs(x[i]) >= floor) { last = i; break; }
  const cut = channels.map((x) => {
    const y = x.slice(from, last + 1 + f);
    for (let i = 0; i < f; i++) y[y.length - f + i] *= 1 - i / (f - 1);
    return y;
  });
  return { channels: cut };
}

const peakOf = (channels) => channels.reduce((p, x) => x.reduce((q, v) => Math.max(q, Math.abs(v)), p), 0);

function run(command, args, options = {}) {
  const r = spawnSync(command, args, { maxBuffer: 1 << 28, ...options });
  if (r.status !== 0) throw new Error(`${command} failed: ${r.stderr ?? r.error}`);
  return r.stdout.toString();
}

function encode(file, channels) {
  const both = new Float32Array(channels[0].length * 2);
  channels.forEach((x, c) => x.forEach((v, i) => { both[i * 2 + c] = v; }));
  /* To a file and not a pipe: the encoder goes back to write the header that gives a decoder the exact length. */
  run('ffmpeg', ['-v', 'error', '-y', '-f', 'f32le', '-ar', String(RATE), '-ac', '2', '-i', '-', '-c:a', 'libmp3lame', '-b:a', '96k', file], { input: Buffer.from(both.buffer) });
}

/* Served to the page: the temporary folder, and the renders it posts back. */
function serve(folder, taken) {
  const server = http.createServer((req, res) => {
    if (req.method === 'POST') {
      const parts = [];
      req.on('data', (d) => parts.push(d));
      req.on('end', () => { taken.set(req.url, Buffer.concat(parts)); res.end(); });
      return;
    }
    if (req.url === '/') { res.setHeader('content-type', 'text/html'); res.end('<!doctype html><title>band</title>'); return; }
    const file = path.join(folder, path.normalize(req.url));
    if (!fs.existsSync(file)) { res.statusCode = 404; res.end(); return; }
    res.setHeader('content-type', file.endsWith('.js') ? 'text/javascript' : 'audio/mpeg');
    res.end(fs.readFileSync(file));
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server)));
}

/* In the page: renders `seconds` of the tune or the fanfare and posts its two channels, one after the other. */
async function render({ what, seconds, rate, start, under }) {
  const { band } = await import('./music.js');
  const ctx = new OfflineAudioContext(2, Math.ceil(seconds * rate), rate);
  if (what === 'tune') {
    const gain = ctx.createGain();
    gain.gain.value = under;
    gain.connect(ctx.destination);
    band(ctx, gain).record(seconds);
  } else band(ctx).fanfare(start);
  const out = await ctx.startRendering();
  await fetch(`/${what}`, { method: 'POST', body: new Blob([out.getChannelData(0), out.getChannelData(1)]) });
}

/* In the page: what a browser makes of a written file, and the step at the wrap from its end to `loopFrom` beside the file's 99th percentile step. */
async function decode({ file, rate, loopFrom }) {
  const bytes = await (await fetch(file)).arrayBuffer();
  const b = await new OfflineAudioContext(2, 1, rate).decodeAudioData(bytes);
  let peak = 0;
  const wraps = [];
  for (let c = 0; c < b.numberOfChannels; c++) {
    const x = b.getChannelData(c);
    for (const v of x) peak = Math.max(peak, Math.abs(v));
    if (loopFrom === null) continue;
    const steps = Float32Array.from({ length: x.length - 1 }, (_, i) => Math.abs(x[i + 1] - x[i])).sort();
    wraps.push({ step: Math.abs(x[loopFrom] - x[x.length - 1]), p99: steps[Math.floor(steps.length * 0.99)] });
  }
  return { samples: b.length, peak, wraps };
}

async function main() {
  const began = Date.now();
  const out = path.resolve(process.argv[2] ?? path.join(HERE, '..', '..', 'sounds', 'music'));
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'deplatformer-music-'));
  fs.cpSync(HERE, tmp, { recursive: true });
  process.stdout.write(run('python3', [path.join(tmp, 'make-band.py')]));
  const { arrange, when } = await import(pathToFileURL(path.join(tmp, 'song.js')).href);
  const parts = arrange(), intro = when(parts.intro), round = when(parts.steps) - intro, bar = when(16);
  const { chromium } = await import('@playwright/test');
  const taken = new Map();
  const server = await serve(tmp, taken);
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    await page.goto(`http://127.0.0.1:${server.address().port}/`);
    const channelsOf = async (what, seconds) => {
      await page.evaluate(render, { what, seconds, rate: RATE, start: START, under: UNDER });
      const b = taken.get(`/${what}`), all = new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
      return [all.slice(0, all.length / 2), all.slice(all.length / 2)];
    };
    const tune = cutTune(await channelsOf('tune', START + intro + round + bar + 0.1), { rate: RATE, start: START, lead: intro + bar, round, seam: SEAM });
    const fanfare = cutFanfare(await channelsOf('fanfare', 10), { rate: RATE, start: START, floor: 0.001, fade: 0.05 });
    fs.mkdirSync(out, { recursive: true });
    for (const [name, channels, loopFrom] of [['deplatformer.mp3', tune.channels, tune.loopFrom], ['deplatformer-star.mp3', fanfare.channels, null]]) {
      const file = path.join(out, name), samples = channels[0].length, peak = peakOf(channels);
      encode(file, channels);
      fs.copyFileSync(file, path.join(tmp, name));
      const back = await page.evaluate(decode, { file: `/${name}`, rate: RATE, loopFrom });
      const bytes = fs.statSync(file).size;
      console.log(`${name}: ${bytes} bytes, ${samples} samples (${(samples / RATE).toFixed(4)} s), decoded ${back.samples}; peak ${peak.toFixed(3)}, decoded ${back.peak.toFixed(3)}`);
      if (loopFrom !== null) console.log(`  loopFrom ${(loopFrom / RATE).toFixed(6)} (sample ${loopFrom}), loop ${samples - loopFrom} samples; wrap step and 99th percentile step by channel: ${back.wraps.map((w) => `${w.step.toFixed(5)} / ${w.p99.toFixed(5)}`).join(', ')}`);
      if (bytes > 1024 * 1024) throw new Error(`${name} is over 1 MiB`);
      if (back.samples !== samples) throw new Error(`${name}: the decoder gives ${back.samples} samples and not ${samples}`);
      if (peak >= 1 || back.peak >= 1) throw new Error(`${name} clips`);
      if (back.wraps.some((w) => w.step > w.p99)) throw new Error(`${name}: the loop has a seam`);
    }
  } finally {
    await browser.close();
    server.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
  console.log(`made in ${((Date.now() - began) / 1000).toFixed(1)} s`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
