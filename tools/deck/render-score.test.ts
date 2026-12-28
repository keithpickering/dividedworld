/**
 * Tests for the score's playback (tools/deck/render-score.mjs) that need no browser: `playSteps` driven into an audio context made by
 * hand that writes down what it is asked, `encodeWav`, and `loadClip`. The real thing, in a real headless shell, is the acceptance test.
 */
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createServer } from 'node:http';
import { pathToFileURL } from 'node:url';
import vm from 'node:vm';
import { encodeWav, loadClip, playSteps, renderScore } from './render-score.mjs';

type Step = { at: number; op: string; node?: number; args: unknown[] };

/** An offline context that writes down every call: nodes are objects with a `log`, `suspend` keeps its callbacks for `reach`. */
function fake() {
  const log: unknown[][] = [];
  const suspends = new Map<number, () => void>();
  const node = (kind: string) => {
    const n: any = { kind, connect: (to: any) => { log.push(['connect', n.kind, to.kind]); return to; }, disconnect: () => { log.push(['disconnect', n.kind]); } };
    const p = (name: string) => new Proxy({}, { get: (_t, m) => (...a: unknown[]) => { log.push(['param', kind, name, String(m), ...a]); } });
    n.gain = p('gain'); n.frequency = p('frequency'); n.Q = p('Q'); n.playbackRate = p('playbackRate');
    n.start = (...a: unknown[]) => log.push(['start', kind, ...a]);
    n.stop = (...a: unknown[]) => log.push(['stop', kind, ...a]);
    return n;
  };
  const ctx: any = {
    sampleRate: 48000, length: 96000, destination: { kind: 'destination' },
    createGain: () => node('gain'), createBufferSource: () => node('bufferSource'), createDynamicsCompressor: () => node('compressor'),
    createBiquadFilter: () => node('biquad'), createConvolver: () => node('convolver'),
    suspend: (t: number) => new Promise<void>((resolve) => { suspends.set(t, resolve); }),
    resume: () => { log.push(['resume']); return Promise.resolve(); },
  };
  return { ctx, log, suspends, reach: async (t: number) => { suspends.get(t)!(); await Promise.resolve(); await Promise.resolve(); } };
}
const empty = { buffers: {}, clips: {} };

test('steps at 0 build the graph at once: nodes, a connection to the destination, a param set at its time', () => {
  const f = fake();
  const steps: Step[] = [
    { at: 0, op: 'create', node: 1, args: ['gain'] },
    { at: 0, op: 'connect', node: 1, args: ['destination'] },
    { at: 0, op: 'param', node: 1, args: ['gain', 'value', 0.25] },
  ];
  const r = playSteps(steps, f.ctx, empty);
  assert.deepEqual(r.errors, []);
  assert.deepEqual(f.log, [['connect', 'gain', 'destination'], ['param', 'gain', 'gain', 'setValueAtTime', 0.25, 0]]);
  assert.equal(f.suspends.size, 0, 'nothing waits for a suspend');
});

test('a later step waits for a suspend at the render quantum at or before it, and is applied there with its own time', async () => {
  const f = fake();
  const at = 1.0003; // 48014.4 frames: the quantum at or before is 48,000 (375 quanta)
  const steps: Step[] = [
    { at: 0, op: 'create', node: 1, args: ['gain'] },
    { at, op: 'param', node: 1, args: ['gain', 'linearRampToValueAtTime', 0.5, at + 0.05] },
  ];
  const r = playSteps(steps, f.ctx, empty);
  assert.deepEqual(f.log, [], 'not applied before the render reaches it');
  assert.deepEqual([...f.suspends.keys()], [1]);
  await f.reach(1);
  assert.deepEqual(f.log, [['param', 'gain', 'gain', 'linearRampToValueAtTime', 0.5, at + 0.05], ['resume']]);
  assert.deepEqual(r.errors, []);
});

test('steps in one quantum share one suspend, in order', async () => {
  const f = fake();
  playSteps([
    { at: 0, op: 'create', node: 1, args: ['gain'] },
    { at: 0.5, op: 'connect', node: 1, args: ['destination'] },
    { at: 0.5005, op: 'disconnect', node: 1, args: [] },
  ], f.ctx, empty);
  assert.equal(f.suspends.size, 1);
  await f.reach([...f.suspends.keys()][0]!);
  assert.deepEqual(f.log.map((l) => l[0]), ['connect', 'disconnect', 'resume']);
});

test('a start whose when is before its step starts at the step, a stop likewise; a start carries its offset', () => {
  const f = fake();
  const buf = { duration: 1 };
  playSteps([
    { at: 0, op: 'create', node: 1, args: ['buffer', { duration: 1 }] },
    { at: 0, op: 'create', node: 2, args: ['bufferSource'] },
    { at: 0, op: 'set', node: 2, args: ['buffer', 1] },
    { at: 0, op: 'start', node: 2, args: [-3, 0.25] },
    { at: 0, op: 'stop', node: 2, args: [2] },
  ], f.ctx, { buffers: { 1: buf }, clips: {} });
  assert.deepEqual(f.log, [['start', 'bufferSource', 0, 0.25], ['stop', 'bufferSource', 2]]);
});

test('a set of a source\'s buffer hands it the decoded buffer; of loop, the flag', () => {
  const f = fake();
  const buf = { duration: 1 };
  let nodeMade: any;
  const make = f.ctx.createBufferSource;
  f.ctx.createBufferSource = () => (nodeMade = make());
  playSteps([
    { at: 0, op: 'create', node: 1, args: ['buffer', { duration: 1 }] },
    { at: 0, op: 'create', node: 2, args: ['bufferSource'] },
    { at: 0, op: 'set', node: 2, args: ['buffer', 1] },
    { at: 0, op: 'set', node: 2, args: ['loop', true] },
    { at: 0, op: 'set', node: 2, args: ['loopEnd', 0.5] },
  ], f.ctx, { buffers: { 1: buf }, clips: {} });
  assert.equal(nodeMade.buffer, buf);
  assert.equal(nodeMade.loop, true);
  assert.equal(nodeMade.loopEnd, 0.5);
});

test('a media element is a gain fed by its clip: play starts the clip at the logged media time, pause stops it, volume sets the gain', () => {
  const f = fake();
  const clip = { duration: 10 };
  playSteps([
    { at: 0, op: 'create', node: 3, args: ['mediaElementSource'] },
    { at: 0, op: 'connect', node: 3, args: ['destination'] },
    { at: 0, op: 'media', node: 3, args: ['volume', 0.5] },
    { at: 0, op: 'media', node: 3, args: ['play', 4] },
    { at: 2, op: 'media', node: 3, args: ['pause', 6] },
  ], f.ctx, { buffers: {}, clips: { 3: clip } });
  assert.deepEqual(f.log.filter((l) => l[0] === 'start' || l[0] === 'stop' || l[0] === 'param'), [
    ['param', 'gain', 'gain', 'setValueAtTime', 0.5, 0],
    ['start', 'bufferSource', 0, 4],
  ]);
});

test('a media pause and a seek while playing stop the old clip source at the step and start a new one at the new time', async () => {
  const f = fake();
  playSteps([
    { at: 0, op: 'create', node: 3, args: ['mediaElementSource'] },
    { at: 0, op: 'media', node: 3, args: ['play', 1] },
    { at: 1, op: 'media', node: 3, args: ['seeked', 5] },
    { at: 1.5, op: 'media', node: 3, args: ['pause', 6] },
  ], f.ctx, { buffers: {}, clips: { 3: { duration: 10 } } });
  for (const t of [...f.suspends.keys()]) await f.reach(t);
  assert.deepEqual(f.log.filter((l) => l[0] === 'start' || l[0] === 'stop'), [
    ['start', 'bufferSource', 0, 1], ['stop', 'bufferSource', 1], ['start', 'bufferSource', 1, 5], ['stop', 'bufferSource', 1.5],
  ]);
});

test('a seek while paused starts nothing', () => {
  const f = fake();
  playSteps([
    { at: 0, op: 'create', node: 3, args: ['mediaElementSource'] },
    { at: 0, op: 'media', node: 3, args: ['pause', 1] },
    { at: 0, op: 'media', node: 3, args: ['seeked', 5] },
  ], f.ctx, { buffers: {}, clips: { 3: { duration: 10 } } });
  assert.deepEqual(f.log.filter((l) => l[0] === 'start'), []);
});

test('a media play with no clip is an error that names the element, collected and not thrown inside the render', () => {
  const f = fake();
  const r = playSteps([
    { at: 0, op: 'create', node: 3, args: ['mediaElementSource'] },
    { at: 0, op: 'media', node: 3, args: ['play', 0] },
  ], f.ctx, empty);
  assert.equal(r.errors.length, 1);
  assert.match(String(r.errors[0]), /media element 3/);
});

test('encodeWav: a RIFF, 16-bit PCM, 2 channels, the rate asked, interleaved and clipped to [-1, 1]', () => {
  const wav = encodeWav([Float32Array.of(0, 1, -1, 2), Float32Array.of(0.5, -0.5, -3, 0)], 48000);
  assert.equal(wav.toString('ascii', 0, 4), 'RIFF');
  assert.equal(wav.toString('ascii', 8, 12), 'WAVE');
  assert.equal(wav.readUInt16LE(20), 1);
  assert.equal(wav.readUInt16LE(22), 2);
  assert.equal(wav.readUInt32LE(24), 48000);
  assert.equal(wav.readUInt16LE(34), 16);
  assert.equal(wav.readUInt32LE(40), 16);
  assert.equal(wav.readUInt32LE(4), wav.length - 8);
  const s = Array.from({ length: 8 }, (_, i) => wav.readInt16LE(44 + 2 * i));
  assert.deepEqual(s, [0, 16384, 32767, -16384, -32768, -32768, 32767, 0]);
});

test('loadClip reads a path, a file: URL, a data: URL and an address the camera would serve, and throws naming the clip when it cannot', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'kb-clip-'));
  const file = join(dir, 'c.bin');
  writeFileSync(file, Buffer.from([1, 2, 3]));
  assert.deepEqual([...(await loadClip(file))], [1, 2, 3]);
  assert.deepEqual([...(await loadClip(pathToFileURL(file).href))], [1, 2, 3]);
  assert.deepEqual([...(await loadClip('data:audio/wav;base64,AQID'))], [1, 2, 3]);
  assert.deepEqual([...(await loadClip('https://x.test/c.mp4', { 'https://x.test/c.mp4': { file, type: 'video/mp4' } }))], [1, 2, 3]);
  await assert.rejects(loadClip(join(dir, 'nope.mp4')), /nope\.mp4/);
  await assert.rejects(loadClip('blob:https://x.test/abc'), /blob:https:\/\/x\.test\/abc/);
  await assert.rejects(loadClip(''), /clip/);
});

test('a suspend the context refuses is an error collected for the caller, naming its time, not an unhandled rejection', async () => {
  const f = fake();
  f.ctx.suspend = (t: number) => Promise.reject(new Error(`cannot suspend at ${t}`));
  const r = playSteps([
    { at: 0, op: 'create', node: 1, args: ['gain'] },
    { at: 1, op: 'connect', node: 1, args: ['destination'] },
  ], f.ctx, empty);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(r.errors.length, 1);
  assert.match(String(r.errors[0]), /suspend at 1/);
});

test('a resume the context refuses after a suspend was reached is an error collected for the caller', async () => {
  const f = fake();
  f.ctx.resume = () => Promise.reject(new Error('cannot resume'));
  const r = playSteps([
    { at: 0, op: 'create', node: 1, args: ['gain'] },
    { at: 1, op: 'connect', node: 1, args: ['destination'] },
  ], f.ctx, empty);
  await f.reach([...f.suspends.keys()][0]!);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(r.errors.length, 1);
  assert.match(String(r.errors[0]), /cannot resume/);
});

test('a step that throws inside a suspend is collected, and the render is still resumed', async () => {
  const f = fake();
  const r = playSteps([
    { at: 0, op: 'create', node: 3, args: ['mediaElementSource'] },
    { at: 0.5, op: 'media', node: 3, args: ['play', 0] },
  ], f.ctx, empty);
  await f.reach([...f.suspends.keys()][0]!);
  assert.deepEqual(f.log, [['resume']]);
  assert.equal(r.errors.length, 1);
  assert.match(String(r.errors[0]), /media element 3/);
});

test('a step at or past the context\'s length is dropped: never applied, no suspend; one just inside is kept', () => {
  const f = fake(); // length 96000 frames, 2 s
  playSteps([
    { at: 0, op: 'create', node: 1, args: ['gain'] },
    { at: 2, op: 'connect', node: 1, args: ['destination'] },
    { at: 2.5, op: 'disconnect', node: 1, args: [] },
  ], f.ctx, empty);
  assert.equal(f.suspends.size, 0);
  assert.deepEqual(f.log, []);
  const g = fake();
  playSteps([{ at: 0, op: 'create', node: 1, args: ['gain'] }, { at: 1.9999, op: 'connect', node: 1, args: ['destination'] }], g.ctx, empty);
  assert.equal(g.suspends.size, 1);
});

test('a step in the first quantum is applied at once, with no suspend', () => {
  const f = fake();
  playSteps([
    { at: 0, op: 'create', node: 1, args: ['gain'] },
    { at: 0.001, op: 'connect', node: 1, args: ['destination'] },
  ], f.ctx, empty);
  assert.equal(f.suspends.size, 0);
  assert.deepEqual(f.log, [['connect', 'gain', 'destination']]);
});

test('a media element\'s clip source connects to its gain, and the gain to the destination', () => {
  const f = fake();
  playSteps([
    { at: 0, op: 'create', node: 3, args: ['mediaElementSource'] },
    { at: 0, op: 'connect', node: 3, args: ['destination'] },
    { at: 0, op: 'media', node: 3, args: ['play', 0] },
  ], f.ctx, { buffers: {}, clips: { 3: { duration: 1 } } });
  assert.deepEqual(f.log.filter((l) => l[0] === 'connect'), [['connect', 'gain', 'destination'], ['connect', 'bufferSource', 'gain']]);
});

test('playSteps names nothing outside itself: its source runs in a bare context that has only what a page has', () => {
  const f = fake();
  const sandbox = vm.runInNewContext(`(${playSteps})`, {});
  const r = sandbox(
    [{ at: 0, op: 'create', node: 1, args: ['gain'] }, { at: 0, op: 'connect', node: 1, args: ['destination'] }, { at: 1, op: 'disconnect', node: 1, args: [] }],
    f.ctx, { buffers: {}, clips: {} });
  assert.equal(r.errors.length, 0);
  assert.deepEqual(f.log, [['connect', 'gain', 'destination']]);
  assert.equal(f.suspends.size, 1);
});

test('loadClip fetches an http URL, and throws naming the clip on a bad status', async () => {
  const server = createServer((req, res) => { if (req.url === '/ok') res.end(Buffer.from([7, 8, 9])); else { res.statusCode = 404; res.end(); } });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  try {
    const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
    assert.deepEqual([...(await loadClip(`${base}/ok`))], [7, 8, 9]);
    await assert.rejects(loadClip(`${base}/missing`), /missing.*404/);
  } finally {
    server.close();
  }
});

test('a data: URL that is not base64 is decoded bytewise: each %XX one byte, other characters as themselves', async () => {
  assert.deepEqual([...(await loadClip('data:application/octet-stream,%C3%A9'))], [0xc3, 0xa9]);
  assert.deepEqual([...(await loadClip('data:application/octet-stream,%FF%00'))], [0xff, 0x00]);
  assert.deepEqual([...(await loadClip('data:text/plain,a%20b'))], [0x61, 0x20, 0x62]);
});

test('a media step on a node that is not a media element is an error naming the node', () => {
  const f = fake();
  const r = playSteps([
    { at: 0, op: 'create', node: 7, args: ['gain'] },
    { at: 0, op: 'media', node: 7, args: ['volume', 1] },
  ], f.ctx, empty);
  assert.equal(r.errors.length, 1);
  assert.match(String(r.errors[0]), /node 7/);
});

test('a decoded-file buffer whose bytes are missing from the score is an error naming its sha, before any browser is opened', async () => {
  const score = {
    zero: 0,
    events: [
      { t: 0, op: 'create', node: 1, args: ['buffer', { duration: 1 }] },
      { t: 0, op: 'create', node: 2, args: ['bufferSource'] },
      { t: 0, op: 'set', node: 2, args: ['buffer', 1] },
      { t: 0, op: 'start', node: 2, args: [0] },
    ],
    buffers: { 1: { sha256: 'feedface' } },
    bytes: {},
  };
  await assert.rejects(renderScore(score, { length: 1, out: join(tmpdir(), 'kb-never.wav') }), /feedface/);
});
