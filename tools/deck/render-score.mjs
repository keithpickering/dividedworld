/**
 * The score played back: what a take's recorded sound (tools/deck/score.mjs) was, rendered to a WAV to be laid under the film.
 *
 * `renderScore(score, { length, out, serve })` plans the score (`planScore`, from the score's zero, `length` seconds), opens the
 * camera's headless shell on about:blank (the camera's own `launchBrowser`, so there is one launch), plays the steps into an
 * `OfflineAudioContext` of 2 channels at 48,000 Hz and `round(length * 48000)` frames, and writes the result as a 16-bit PCM RIFF WAV.
 * The browser does the mixing because the page's sound was made with Web Audio's own nodes (gains, filters, a compressor, a convolver):
 * playing the same calls into an offline context is the one way to hear what the page would have played.
 *
 * `playSteps(steps, ctx, { buffers, clips })` is the pure part and is the page's too (its source is sent to the browser, so it names
 * nothing outside itself): it takes the steps and an audio-context-like object, and a test drives it with a fake. A step is applied by
 * its kind. A param call, `start`, `stop` and a media step carry their own time, so applied before or at the render they land on the
 * sample asked. A connection, a `set` and a `create` have no time of their own in an offline graph, so a step with any is applied in a
 * `suspend` at the render quantum (128 frames, 2.7 ms) AT OR BEFORE its time: a connection changes up to one quantum early and never
 * late, so a note scheduled to the sample never misses its own connection. Steps in one quantum share one suspend. A step that lies in
 * the first quantum is applied before rendering starts, and one whose quantum starts at or past the render's end cannot be heard and is dropped. An
 * error inside a suspend cannot be thrown to the caller, so `playSteps` returns `{ errors }`, which `renderScore` throws after the render.
 *
 * Buffers: `buffers[id]` is the decoded buffer a `set buffer` names; `clips[node]` is the decoded clip a media element plays. The
 * browser part builds them from the score: a decoded file's bytes sit under their SHA-256 in `score.bytes`, and a `createBuffer`'s
 * channels (float32, base64) in `score.buffers[id]`.
 *
 * A media element's sound is its clip's audio track, decoded with `decodeAudioData` (Chromium's headless shell decodes what its codecs
 * do: a clip with an audio track in a codec it lacks fails the render, naming the clip). The element is a gain node: `volume` sets the
 * gain, `play` starts a source of the clip at the logged media time and `pause` stops it, `seeked` while playing restarts it at the new
 * time and while paused only moves the time. Not modeled: an element's `playbackRate`, its `loop`, and its end (the clip simply ends).
 *
 * A clip is found by its `currentSrc` as the score logged it (`loadClip`): an address in `serve` (the camera's own map, `{ url: { file,
 * type } }`, so a film's clip is the file the camera answered with), a `data:` URL, a `file:` URL, an http(s) URL fetched, or a path
 * (relative to the working directory). Anything else (a `blob:` URL, an empty source) cannot be read after the page is gone, and the
 * error names the clip. Only the clips of elements that play are read.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { launchBrowser, loadPage } from '../hype/camera.mjs';
import { planScore } from './score-plan.mjs';

const RATE = 48000;

/**
 * Plays `steps` into `ctx` (an OfflineAudioContext, or a stand-in with its `createX`, `destination`, `sampleRate`, `length`,
 * `suspend` and `resume`). Self-contained: no outside names, since the browser is given this function's source.
 */
export function playSteps(steps, ctx, { buffers, clips }) {
  const QUANTUM = 128;
  const errors = [];
  const nodes = new Map();
  const media = new Map(); // node id -> { gain, source }
  const total = ctx.length;
  const need = (table, key, what) => { if (!table[key]) throw new Error(`${what} ${key} was not given to the player`); return table[key]; };
  const target = (to) => (to === 'destination' ? ctx.destination : nodes.get(to));

  const stopMedia = (m, at) => { if (m.source) { m.source.stop(at); m.source = null; } };
  const startMedia = (id, m, at, mediaTime) => {
    const source = ctx.createBufferSource();
    source.buffer = need(clips, id, 'the clip of media element');
    source.connect(m.gain);
    source.start(at, mediaTime);
    m.source = source;
  };

  const apply = (s) => {
    const { at, op, node, args } = s;
    if (op === 'create') {
      const kind = args[0];
      if (kind === 'buffer') return;
      const make = { gain: 'createGain', bufferSource: 'createBufferSource', compressor: 'createDynamicsCompressor', biquad: 'createBiquadFilter', convolver: 'createConvolver', mediaElementSource: 'createGain' }[kind];
      if (!make) throw new Error(`the score creates a "${kind}" node, which the player does not know`);
      const n = ctx[make]();
      nodes.set(node, n);
      if (kind === 'mediaElementSource') media.set(node, { gain: n, source: null, playing: false });
    } else if (op === 'connect') nodes.get(node).connect(target(args[0]));
    else if (op === 'disconnect') { if (args.length === 0) nodes.get(node).disconnect(); else nodes.get(node).disconnect(target(args[0])); }
    else if (op === 'param') {
      const [name, method, ...values] = args;
      const p = nodes.get(node)[name];
      if (method === 'value') p.setValueAtTime(values[0], at);
      else p[method](...values);
    } else if (op === 'set') {
      const [field, value] = args;
      nodes.get(node)[field] = field === 'buffer' ? (value === null ? null : need(buffers, value, 'buffer')) : value;
    } else if (op === 'start') {
      /* A `when` already past starts now, as in a browser. */
      const when = Math.max(args[0], at);
      if (args.length > 1) nodes.get(node).start(when, args[1]); else nodes.get(node).start(when);
    } else if (op === 'stop') nodes.get(node).stop(Math.max(args[0], at));
    else if (op === 'media') {
      const m = media.get(node);
      if (!m) throw new Error(`a media step names node ${node}, which the score did not create as a media element`);
      const [action, value] = args;
      if (action === 'volume') m.gain.gain.setValueAtTime(value, at);
      else if (action === 'play') { stopMedia(m, at); m.playing = true; startMedia(node, m, at, value); }
      else if (action === 'pause') { stopMedia(m, at); m.playing = false; }
      else if (action === 'seeked') { if (m.playing) { stopMedia(m, at); startMedia(node, m, at, value); } }
    } else throw new Error(`the score has a step "${op}", which the player does not know`);
  };
  const run = (s) => { try { apply(s); } catch (e) { errors.push(e); } };

  /* Group by the quantum at or before each step's time (a frame count that is a whole number of quanta), in the steps' order. */
  const groups = new Map();
  for (const s of steps) {
    const q = Math.floor((s.at * ctx.sampleRate) / QUANTUM) * QUANTUM;
    if (q >= total) continue;
    if (!groups.has(q)) groups.set(q, []);
    groups.get(q).push(s);
  }
  for (const [q, group] of [...groups].sort((a, b) => a[0] - b[0])) {
    if (q === 0) { for (const s of group) run(s); continue; }
    /* A refusal of the suspend and a refusal of the resume inside it are both collected for the caller. */
    ctx.suspend(q / ctx.sampleRate).then(() => { for (const s of group) run(s); return ctx.resume(); }).catch((e) => { errors.push(e); });
  }
  return { errors };
}

/** A RIFF WAV, 16-bit PCM, of `channels` (equal-length Float32Arrays, clipped to [-1, 1]), interleaved, at `rate`. */
export function encodeWav(channels, rate) {
  const n = channels.length;
  const frames = channels[0].length;
  const data = Buffer.alloc(frames * n * 2);
  for (let f = 0; f < frames; f++) {
    for (let c = 0; c < n; c++) {
      const v = Math.max(-1, Math.min(1, channels[c][f]));
      data.writeInt16LE(Math.round(v < 0 ? v * 32768 : v * 32767), (f * n + c) * 2);
    }
  }
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + data.length, 4); h.write('WAVE', 8); h.write('fmt ', 12);
  h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(n, 22); h.writeUInt32LE(rate, 24);
  h.writeUInt32LE(rate * n * 2, 28); h.writeUInt16LE(n * 2, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(data.length, 40);
  return Buffer.concat([h, data]);
}

/** The bytes of the clip a media element had as its `currentSrc`, by the ways the header names; throws an Error naming the clip. */
export async function loadClip(src, serve = {}) {
  const fail = (why) => new Error(`clip ${JSON.stringify(src)}: ${why}`);
  try {
    if (!src) throw fail('the element had no source');
    if (serve[src]) return readFileSync(serve[src].file);
    if (src.startsWith('data:')) {
      const comma = src.indexOf(',');
      const head = src.slice(5, comma);
      const body = src.slice(comma + 1);
      if (head.endsWith(';base64')) return Buffer.from(body, 'base64');
      /* RFC 2397: each %XX is one byte; any other character is its own (UTF-8) bytes. */
      return Buffer.concat(body.split(/(%[0-9a-f]{2})/i).map((part) => (/^%[0-9a-f]{2}$/i.test(part) ? Buffer.from([parseInt(part.slice(1), 16)]) : Buffer.from(part, 'utf8'))));
    }
    if (src.startsWith('file:')) return readFileSync(fileURLToPath(src));
    if (/^https?:/.test(src)) {
      const r = await fetch(src);
      if (!r.ok) throw fail(`${r.status} ${r.statusText}`);
      return Buffer.from(await r.arrayBuffer());
    }
    if (/^[a-z][a-z0-9+.-]*:/i.test(src) && !/^[a-z]:[\\/]/i.test(src)) throw fail('this kind of address cannot be read after the page is gone');
    return readFileSync(src);
  } catch (e) {
    if (e instanceof Error && e.message.startsWith('clip ')) throw e;
    throw fail(`could not be read (${e instanceof Error ? e.message : e})`);
  }
}

/**
 * The page's half: builds the buffers and clips in the offline context, plays the steps, renders, and answers the channels as
 * base64 float32. It runs in the browser, so it names nothing outside itself and takes `playSteps` as its argument.
 */
async function renderInPage(playSteps, { steps, frames, rate, buffers, clips, sources }) {
  const fromB64 = (s) => { const bin = atob(s); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u; };
  const toB64 = (u8) => { let bin = ''; for (let i = 0; i < u8.length; i += 8192) bin += String.fromCharCode.apply(null, u8.subarray(i, i + 8192)); return btoa(bin); };
  const ctx = new OfflineAudioContext(2, frames, rate);
  const made = {};
  for (const [id, b] of Object.entries(buffers)) {
    if (b.sha256) made[id] = await ctx.decodeAudioData(fromB64(b.bytes).buffer);
    else {
      const data = b.channels.map((c) => new Float32Array(fromB64(c).buffer));
      const buf = ctx.createBuffer(data.length, data[0].length, b.sampleRate);
      data.forEach((d, i) => buf.copyToChannel(d, i));
      made[id] = buf;
    }
  }
  const decoded = {};
  const heard = {};
  for (const [node, src] of Object.entries(clips)) {
    if (!decoded[src]) {
      try { decoded[src] = await ctx.decodeAudioData(fromB64(sources[src]).buffer); } catch (e) { throw new Error(`clip ${JSON.stringify(src)}: could not be decoded (${e && e.message ? e.message : e})`); }
    }
    heard[node] = decoded[src];
  }
  const run = playSteps(steps, ctx, { buffers: made, clips: heard });
  const out = await ctx.startRendering();
  if (run.errors.length) throw run.errors[0];
  return [0, 1].map((c) => { const a = out.getChannelData(c); return toB64(new Uint8Array(a.buffer, a.byteOffset, a.byteLength)); });
}

/**
 * Renders `score` (a camera's `score()`) to the WAV `out`, `length` seconds from the score's zero. `serve` is the camera's own
 * address map, for a clip the page loaded from an address the camera answered.
 */
export async function renderScore(score, { length, out, serve = {} }) {
  const frames = Math.round(length * RATE);
  const steps = planScore(score, { length });
  /* Which buffers and which clips: what the steps use, so a take's unused bytes are not sent to the browser. */
  const buffers = {};
  const clips = {}; // node -> src
  const sources = {}; // src -> base64: a clip two elements play is sent once
  for (const s of steps) {
    if (s.op === 'set' && s.args[0] === 'buffer' && s.args[1] !== null) {
      const id = s.args[1];
      const b = score.buffers?.[id];
      if (!b) throw new Error(`the score sets buffer ${id}, which it holds no data for`);
      if (b.sha256 && score.bytes?.[b.sha256] === undefined) throw new Error(`buffer ${id}: its file (sha256 ${b.sha256}) is not in the score's bytes`);
      if (!buffers[id]) buffers[id] = b.sha256 ? { sha256: b.sha256, bytes: score.bytes[b.sha256] } : b;
    } else if (s.op === 'media' && s.args[0] === 'play' && !clips[s.node]) {
      const src = score.media?.[s.node]?.src ?? '';
      if (sources[src] === undefined) sources[src] = (await loadClip(src, serve)).toString('base64');
      clips[s.node] = src;
    }
  }
  const { chrome, cdp } = await launchBrowser();
  try {
    const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
    const S = (method, params) => cdp.send(method, params, sessionId);
    await loadPage(S, 'about:blank');
    const payload = JSON.stringify({ steps, frames, rate: RATE, buffers, clips, sources });
    const r = await S('Runtime.evaluate', { expression: `(${renderInPage})(${playSteps}, ${payload})`, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(`the score could not be rendered: ${r.exceptionDetails.exception?.description ?? r.exceptionDetails.text}`);
    const channels = r.result.value.map((c) => { const b = Buffer.from(c, 'base64'); return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); });
    if (channels.some((c) => c.length !== frames)) throw new Error(`the render came back ${channels.map((c) => c.length).join(' and ')} frames long, not the ${frames} asked for`);
    writeFileSync(out, encodeWav(channels, RATE));
  } finally {
    try { await cdp.send('Browser.close'); } catch { /* gone */ }
    chrome.kill();
  }
}
