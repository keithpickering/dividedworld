/** Tests for scoreScript: the recording context, run in a node:vm "page" with a clock and a media element made by hand, and driven by the real mixer. */
import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import { test } from 'node:test';
import vm from 'node:vm';
import { checkScore } from '../hype/camera.mjs';
import { createMixer } from '../../engine/ui/audio/mixer.ts';
import { planScore } from './score-plan.mjs';
import { scoreScript } from './score.mjs';

type Ev = { t: number; op: string; node?: number; args: unknown[] };
type Score = { zero: number; events: Ev[]; faults: { t: number; message: string }[]; buffers: Record<string, any>; bytes: Record<string, string>; media: Record<string, { src: string }> };

/** A page: a clock in ms that `advance` moves (running the timers it passes), a decoder whose duration is the bytes' length over 1000, and the script run in it. */
function page(offline?: unknown) {
  let ms = 0;
  let timers: Array<{ id: number; at: number; fn: () => void }> = [];
  let seq = 0;
  class Offline {
    async decodeAudioData(b: ArrayBuffer) { const duration = b.byteLength / 1000; (b as any).transfer?.(); return { duration }; }
  }
  const win: any = {
    performance: { now: () => ms }, OfflineAudioContext: offline ?? Offline, crypto: webcrypto, btoa: (s: string) => Buffer.from(s, 'binary').toString('base64'),
    setTimeout: (fn: () => void, d = 0) => { timers.push({ id: ++seq, at: ms + d, fn }); return seq; },
    clearTimeout: (id: number) => { timers = timers.filter((t) => t.id !== id); },
  };
  win.window = win;
  const vmctx = vm.createContext(win);
  const before = new Set(Object.getOwnPropertyNames(vm.runInContext('globalThis', vmctx)));
  vm.runInContext(scoreScript(), vmctx);
  const advance = (d: number) => {
    const to = ms + d;
    for (;;) {
      const due = timers.filter((t) => t.at <= to).sort((a, b) => a.at - b.at)[0];
      if (!due) break;
      timers = timers.filter((t) => t !== due);
      ms = due.at;
      due.fn();
    }
    ms = to;
  };
  const score = (): Score => JSON.parse(JSON.stringify(win.__deckScore()));
  return { win, vmctx, advance, score, ctx: () => new win.AudioContext(), leaked: [...Object.getOwnPropertyNames(win)].filter((k) => !before.has(k)), timers: () => timers.length };
}
const bytesOf = (n: number, fill = 1) => new Uint8Array(n).fill(fill).buffer;
const events = (s: Score, op: string) => s.events.filter((e) => e.op === op);

test('it sets AudioContext and webkitAudioContext and __deckScore, and nothing else', () => {
  const p = page();
  assert.equal(p.win.AudioContext, p.win.webkitAudioContext);
  assert.deepEqual([...p.leaked].filter((k) => !['AudioContext', 'webkitAudioContext', '__deckScore'].includes(k)), []);
  assert.deepEqual(Object.keys(p.score()), ['zero', 'events', 'faults', 'buffers', 'bytes', 'media']);
  assert.equal(p.score().zero, 0);
});

test('the clock is performance.now() / 1000; a context starts suspended and runs once resumed; mark() sets zero', async () => {
  const p = page();
  const c = p.ctx();
  assert.equal(c.state, 'suspended');
  p.advance(1500);
  assert.equal(c.currentTime, 1.5);
  await c.resume();
  assert.equal(c.state, 'running');
  await c.suspend();
  assert.equal(c.state, 'suspended');
  p.advance(500);
  p.win.__deckScore.mark();
  assert.equal(p.score().zero, 2);
});

test('nodes, connects, params, settable fields, start and stop are written down with the page\'s time', () => {
  const p = page();
  const c = p.ctx();
  p.advance(1000);
  const g = c.createGain();
  const lp = c.createBiquadFilter();
  const comp = c.createDynamicsCompressor();
  const cv = c.createConvolver();
  const src = c.createBufferSource();
  g.gain.value = 0.5;
  g.gain.setValueAtTime(0, 1);
  g.gain.linearRampToValueAtTime(1, 2);
  g.gain.exponentialRampToValueAtTime(2, 3);
  g.gain.setTargetAtTime(0.1, 3, 0.5);
  g.gain.cancelScheduledValues(4);
  lp.type = 'lowpass'; lp.frequency.value = 800; lp.Q.value = 0;
  for (const k of ['threshold', 'knee', 'ratio', 'attack', 'release']) comp[k].value = 1;
  cv.normalize = true;
  src.loop = true; src.loopStart = 1; src.loopEnd = 2; src.playbackRate.setValueAtTime(2, 1);
  src.connect(lp); lp.connect(g); g.connect(comp); comp.connect(c.destination); g.disconnect(comp); g.disconnect();
  const s = p.score();
  const kinds = events(s, 'create').map((e) => e.args[0]);
  assert.deepEqual(kinds, ['gain', 'biquad', 'compressor', 'convolver', 'bufferSource']);
  assert.ok(s.events.every((e) => e.t === 1));
  const of = (op: string, node: number) => events(s, op).filter((e) => e.node === node).map((e) => e.args);
  assert.deepEqual(of('param', 1), [['gain', 'value', 0.5], ['gain', 'setValueAtTime', 0, 1], ['gain', 'linearRampToValueAtTime', 1, 2], ['gain', 'exponentialRampToValueAtTime', 2, 3], ['gain', 'setTargetAtTime', 0.1, 3, 0.5], ['gain', 'cancelScheduledValues', 4]]);
  assert.deepEqual(of('set', 5), [['loop', true], ['loopStart', 1], ['loopEnd', 2]]);
  assert.deepEqual(of('set', 4), [['normalize', true]]);
  assert.deepEqual(of('set', 2), [['type', 'lowpass']]);
  assert.deepEqual(of('connect', 5), [[2]]);
  assert.deepEqual(of('connect', 3), [['destination']]);
  assert.deepEqual(of('disconnect', 1), [[3], []]);
  assert.deepEqual(of('param', 3).map((a) => a[0]), ['threshold', 'knee', 'ratio', 'attack', 'release']);
  assert.deepEqual(of('param', 5), [['playbackRate', 'setValueAtTime', 2, 1]]);
});

test('a param read mid-ramp answers where the ramp is, since the mixer writes what it read back', () => {
  const p = page();
  const g = p.ctx().createGain();
  assert.equal(g.gain.value, 1);
  g.gain.setValueAtTime(0, 0);
  g.gain.linearRampToValueAtTime(1, 2);
  p.advance(500);
  assert.equal(g.gain.value, 0.25);
  assert.throws(() => { g.gain.value = Number.NaN; }, /finite/);
});

test('start and stop: when defaults to now, the offset is kept only when given', () => {
  const p = page();
  const c = p.ctx();
  const src = c.createBufferSource();
  p.advance(250);
  src.start();
  src.stop(4);
  c.createBufferSource().start(3, 0.5);
  const s = p.score();
  assert.deepEqual(events(s, 'start').map((e) => e.args), [[0.25], [3, 0.5]]);
  assert.deepEqual(events(s, 'stop').map((e) => e.args), [[4]]);
});

test('connecting to a param, or to something it never made, throws', () => {
  const p = page();
  const c = p.ctx();
  const g = c.createGain();
  assert.throws(() => g.connect(g.gain), /AudioParam/);
  assert.throws(() => g.connect({}), /node/);
});

test('a property the recorder lacks throws naming it, on the context, a node, a param and a buffer, to read and to write', async () => {
  const p = page();
  const c = p.ctx();
  const g = c.createGain();
  const src = c.createBufferSource();
  const buf = c.createBuffer(1, 4, 8);
  assert.throws(() => c.createOscillator, /AudioContext has no "createOscillator"/);
  assert.throws(() => c.listener, /"listener"/);
  assert.throws(() => g.pan, /GainNode has no "pan"/);
  assert.throws(() => g.gain.detune, /AudioParam has no "detune"/);
  assert.throws(() => src.detune, /"detune"/);
  assert.throws(() => c.destination.channelCount, /"channelCount"/);
  assert.throws(() => buf.copyFromChannel, /AudioBuffer has no "copyFromChannel"/);
  assert.throws(() => { c.currentTime = 4; }, /currentTime/);
  assert.throws(() => { g.channelCount = 1; }, /channelCount/);
  assert.throws(() => { g.gain.detune = 1; }, /detune/);
  assert.throws(() => { g.connect = null; }, /connect/);
  assert.throws(() => { buf.name = 'x'; }, /name/);
  assert.throws(() => { src.playbackRate = 2; }, /playbackRate/);
  assert.equal(p.score().events.filter((e) => e.op === 'set').length, 0, 'a refused write is not written down');
});

test('then reads as undefined on the context, nodes and buffers, so awaiting one does not throw; symbols and toJSON are safe', async () => {
  const p = page();
  const c = p.ctx();
  assert.equal(await c, c);
  const g = c.createGain();
  assert.equal(await g, g);
  const buf = await c.decodeAudioData(bytesOf(2000));
  assert.equal((await Promise.resolve(buf)).duration, 2);
  assert.equal(c.then, undefined);
  assert.equal(g.toJSON, undefined);
  assert.equal(g[Symbol.toPrimitive], undefined);
  assert.doesNotThrow(() => String(g));
});

test('decodeAudioData decodes for real in an OfflineAudioContext, in both forms, and keeps identical bytes once under their SHA-256', async () => {
  const p = page();
  const c = p.ctx();
  const a = await c.decodeAudioData(bytesOf(3000, 7));
  const b = await new Promise<any>((ok, fail) => { const r = c.decodeAudioData(bytesOf(3000, 7), ok, fail); assert.ok(r === undefined || typeof r.then === 'function'); });
  assert.equal(a.duration, 3);
  assert.equal(b.duration, 3);
  const other = await c.decodeAudioData(bytesOf(1000, 9));
  const s = p.score();
  assert.deepEqual(events(s, 'create').map((e) => e.args), [['buffer', { duration: 3 }], ['buffer', { duration: 3 }], ['buffer', { duration: 1 }]]);
  const sha = (await import('node:crypto')).createHash('sha256').update(Buffer.alloc(3000, 7)).digest('hex');
  assert.equal(Object.keys(s.bytes).length, 2, 'two identical decodes keep their bytes once');
  assert.equal(s.bytes[sha], Buffer.alloc(3000, 7).toString('base64'));
  const [e1, e2, e3] = events(s, 'create');
  assert.deepEqual([s.buffers[e1!.node!], s.buffers[e2!.node!]], [{ sha256: sha }, { sha256: sha }]);
  assert.notEqual(s.buffers[e3!.node!].sha256, sha);
  assert.ok(other);
});

test('a bad file rejects and calls the failure callback', async () => {
  const c = page(class { async decodeAudioData() { throw new Error('bad'); } }).ctx();
  await assert.rejects(c.decodeAudioData(bytesOf(10)), /bad/);
  const seen: unknown[] = [];
  await c.decodeAudioData(bytesOf(10), undefined, (e: unknown) => seen.push(e)).catch(() => {});
  assert.equal(seen.length, 1);
});

test('createBuffer: its channels are real arrays, and are kept as they stand when a source starts, and when a convolver takes the buffer', () => {
  const p = page();
  const c = p.ctx();
  const buf = c.createBuffer(2, 4, 8);
  assert.equal(buf.duration, 0.5);
  buf.getChannelData(0).set([1, 2, 3, 4]);
  const src = c.createBufferSource();
  src.buffer = buf;
  buf.getChannelData(1)[0] = 5;
  src.start();
  buf.getChannelData(0)[0] = 99;
  const s = p.score();
  const id = events(s, 'create')[0]!.node!;
  assert.deepEqual(events(s, 'create')[0]!.args, ['buffer', { duration: 0.5 }]);
  assert.deepEqual(events(s, 'set')[0]!.args, ['buffer', id]);
  const kept = s.buffers[id];
  assert.equal(kept.sampleRate, 8);
  const decode = (b64: string) => [...new Float32Array(Uint8Array.from(Buffer.from(b64, 'base64')).buffer)];
  assert.deepEqual(kept.channels.map(decode), [[1, 2, 3, 4], [5, 0, 0, 0]], 'as they stood at the start');
  const imp = c.createBuffer(1, 2, 8);
  imp.getChannelData(0).set([7, 8]);
  const cv = c.createConvolver();
  cv.buffer = imp;
  const k = p.score().buffers[events(p.score(), 'create').filter((e) => e.args[0] === 'buffer')[1]!.node!];
  assert.deepEqual(k.channels.map(decode), [[7, 8]]);
  assert.throws(() => buf.getChannelData(2), /no such channel/);
});

test('a media element: its currentSrc is kept, and play, pause, seeked and volumechange are written with its currentTime and volume', () => {
  const p = page();
  const c = p.ctx();
  const el: any = new EventTarget();
  Object.assign(el, { currentSrc: 'http://x/v.mp4', currentTime: 0, volume: 1, paused: true });
  const m = c.createMediaElementSource(el);
  m.connect(c.createGain());
  p.advance(100);
  el.currentTime = 1.5; el.dispatchEvent(new Event('play'));
  p.advance(100);
  el.currentTime = 9; el.dispatchEvent(new Event('seeked'));
  el.volume = 0.3; el.dispatchEvent(new Event('volumechange'));
  p.advance(100);
  el.currentTime = 9.2; el.dispatchEvent(new Event('pause'));
  const s = p.score();
  const id = events(s, 'create')[0]!.node!;
  assert.deepEqual(s.media[id], { src: 'http://x/v.mp4' });
  assert.deepEqual(events(s, 'media').filter((e) => e.t > 0).map((e) => [e.node, e.args]), [[id, ['play', 1.5]], [id, ['seeked', 9]], [id, ['volume', 0.3]], [id, ['pause', 9.2]]]);
  assert.throws(() => c.createMediaElementSource(el), /already/);
  assert.throws(() => m.start, /"start"/);
});

test('an element given before it has settled its source is named by the source it takes, on its first event that has one', () => {
  const p = page();
  const el: any = new EventTarget();
  Object.assign(el, { currentSrc: '', currentTime: 0, volume: 1, paused: true });
  p.ctx().createMediaElementSource(el);
  const id = events(p.score(), 'create')[0]!.node!;
  assert.deepEqual(p.score().media[id], { src: '' });
  el.currentSrc = 'http://x/late.mp4'; el.dispatchEvent(new Event('loadstart'));
  assert.deepEqual(p.score().media[id], { src: 'http://x/late.mp4' });
  el.currentSrc = 'http://x/other.mp4'; el.dispatchEvent(new Event('play'));
  assert.deepEqual(p.score().media[id], { src: 'http://x/late.mp4' });
  const el2: any = new EventTarget();
  Object.assign(el2, { currentSrc: '', currentTime: 0, volume: 1, paused: true });
  p.ctx().createMediaElementSource(el2);
  const id2 = events(p.score(), 'create')[1]!.node!;
  el2.currentSrc = 'http://x/v2.mp4'; el2.dispatchEvent(new Event('play'));
  assert.deepEqual(p.score().media[id2], { src: 'http://x/v2.mp4' });
});

test('an unsettled element is named by pause, seeked or volumechange too, or when the score is read; one that never takes a source stays unnamed', () => {
  for (const kind of ['pause', 'seeked', 'volumechange']) {
    const p = page();
    const el: any = new EventTarget();
    Object.assign(el, { currentSrc: '', currentTime: 0, volume: 1, paused: true });
    p.ctx().createMediaElementSource(el);
    const id = events(p.score(), 'create')[0]!.node!;
    el.currentSrc = `http://x/${kind}.mp4`; el.dispatchEvent(new Event(kind));
    el.currentSrc = 'http://x/later.mp4';
    assert.deepEqual(p.score().media[id], { src: `http://x/${kind}.mp4` }, kind);
  }
  const p = page();
  const quiet: any = new EventTarget();
  Object.assign(quiet, { currentSrc: '', currentTime: 0, volume: 1, paused: true });
  const never: any = new EventTarget();
  Object.assign(never, { currentSrc: '', currentTime: 0, volume: 1, paused: true });
  p.ctx().createMediaElementSource(quiet);
  p.ctx().createMediaElementSource(never);
  const [a, b] = events(p.score(), 'create').map((e) => e.node!);
  quiet.currentSrc = 'http://x/quiet.mp4';
  assert.deepEqual(p.score().media[a!], { src: 'http://x/quiet.mp4' });
  assert.deepEqual(p.score().media[b!], { src: '' });
});

test('a muted element sounds nothing: its volume is written as 0 while muted, and an unmute writes its own volume', () => {
  const p = page();
  const el: any = new EventTarget();
  Object.assign(el, { currentSrc: 's', currentTime: 0, volume: 0.7, paused: true, muted: true });
  p.ctx().createMediaElementSource(el);
  p.advance(100);
  el.muted = false; el.dispatchEvent(new Event('volumechange'));
  p.advance(100);
  el.muted = true; el.dispatchEvent(new Event('volumechange'));
  assert.deepEqual(events(p.score(), 'media').map((e) => e.args), [['volume', 0], ['volume', 0.7], ['volume', 0]]);
});

test('an element already playing when it is given is written down playing, with its volume', () => {
  const p = page();
  const el: any = new EventTarget();
  Object.assign(el, { currentSrc: 's', currentTime: 4, volume: 0.5, paused: false });
  p.ctx().createMediaElementSource(el);
  assert.deepEqual(events(p.score(), 'media').map((e) => e.args), [['volume', 0.5], ['play', 4]]);
});

test('onended fires on the page\'s clock at a stop\'s when, or a one-shot\'s natural end, never for a loop', async () => {
  const p = page();
  const c = p.ctx();
  const buf = await c.decodeAudioData(bytesOf(2000));
  const make = () => { const s = c.createBufferSource(); s.buffer = buf; const fired: number[] = []; s.onended = () => fired.push(c.currentTime); return { s, fired }; };
  const one = make(); one.s.start(); // ends at 2
  const cut = make(); cut.s.start(); cut.s.stop(1);
  const loop = make(); loop.s.loop = true; loop.s.start(); loop.s.stop(3);
  const forever = make(); forever.s.loop = true; forever.s.start();
  const offset = make(); offset.s.start(0, 1.5); // ends at 0.5
  const moved = make(); moved.s.loop = true; moved.s.start(); moved.s.stop(1); moved.s.stop(2.5); // the later stop replaces the earlier, as Web Audio's does
  p.advance(4000);
  assert.deepEqual([one.fired, cut.fired, loop.fired, forever.fired, offset.fired, moved.fired], [[2], [1], [3], [], [0.5], [2.5]]);
});

test('the real mixer plays a one-shot and a loop from a point through it, and the score plans', async () => {
  const p = page();
  const mixer = createMixer({ makeContext: () => p.ctx(), fetchBytes: async () => bytesOf(5000), now: () => 0 });
  mixer.setBus('game', { on: true, volume: 100 });
  assert.equal(await mixer.unlock(), true);
  const slot = { key: 'k', src: '/a.mp3', bus: 'game', caption: 'A', captionKind: 'incidental' } as const;
  const loopSlot = { key: 'l', src: '/l.mp3', bus: 'game', caption: 'L', captionKind: 'incidental', loop: true, loopFrom: 2 } as const;
  assert.deepEqual(await mixer.play(slot), { lengthMs: 5000 });
  const h = await mixer.loop(loopSlot);
  assert.ok(h);
  p.advance(1000);
  h!.setGain(1);
  h!.setRate(1.5);
  p.advance(1000);
  h!.stop(100);
  p.advance(8000);
  const s = p.score();
  const ops = s.events.map((e) => e.op);
  for (const op of ['create', 'connect', 'param', 'set', 'start', 'stop']) assert.ok(ops.includes(op), op);
  assert.deepEqual(events(s, 'set').filter((e) => e.args[0] === 'loopStart' || e.args[0] === 'loopEnd').map((e) => e.args), [['loopStart', 2], ['loopEnd', 5]]);
  assert.ok(events(s, 'connect').some((e) => e.args[0] === 'destination'), 'the limiter reaches the speakers');
  assert.equal(events(s, 'create').filter((e) => e.args[0] === 'bufferSource').length, 2);
  assert.ok(events(s, 'param').some((e) => e.args[1] === 'linearRampToValueAtTime'));
  assert.ok(events(s, 'param').some((e) => e.args[0] === 'playbackRate' && e.args[1] === 'setTargetAtTime'));
  assert.deepEqual(events(s, 'create').filter((e) => e.args[0] === 'buffer').length, 2);
  assert.equal(Object.keys(s.bytes).length, 1, 'both files are the same bytes');
  assert.deepEqual(s.faults, [], 'normal play through the real mixer faults nothing, so a good take is never failed');
  assert.doesNotThrow(() => planScore(s, { length: 100 }));
  const carriedAt = (zero: number) => planScore({ ...s, zero }, { length: 100 }).filter((x) => x.at === 0 && x.op === 'start');
  assert.equal(carriedAt(1.5).length, 2, 'both are still sounding at 1.5 s');
  assert.equal(carriedAt(6).length, 0, 'the one-shot ended on its own and the loop was stopped');
});

test('the mixer plays a media element and a resonant loop through it too', async () => {
  const p = page();
  const mixer = createMixer({ makeContext: () => p.ctx(), fetchBytes: async () => bytesOf(2000), now: () => 0 });
  mixer.setBus('game', { on: true, volume: 100 });
  await mixer.unlock();
  const el: any = new EventTarget();
  Object.assign(el, { currentSrc: 'v', currentTime: 0, volume: 1, paused: true, muted: true });
  mixer.element(el, 'game');
  const res = { baseHz: 200, decayS: 0.1, damping: 1, aspect: 1.5, wet: 0.3 };
  const h = await mixer.loop({ key: 'r', src: '/r.mp3', bus: 'game', caption: 'R', captionKind: 'incidental', loop: true, tone: true, resonance: res } as never);
  h!.setTone(500);
  const s = p.score();
  assert.ok(events(s, 'create').some((e) => e.args[0] === 'mediaElementSource'));
  assert.ok(events(s, 'create').some((e) => e.args[0] === 'convolver'));
  assert.ok(Object.values(s.buffers).some((b) => b.channels?.length === 2), 'the impulse is kept');
  assert.deepEqual(s.faults, [], 'normal play (element, resonance) faults nothing');
  assert.doesNotThrow(() => planScore(s, { length: 100 }));
});

test('decodeAudioData without crypto.subtle rejects, and calls the failure callback, with a named error', async () => {
  const p = page();
  p.win.crypto = {};
  const c = p.ctx();
  let seen: any = null;
  await assert.rejects(c.decodeAudioData(bytesOf(10), () => {}, (e: any) => { seen = e; }), /score: crypto\.subtle is unavailable \(the page needs a secure context\)/);
  assert.match(String(seen?.message), /crypto\.subtle is unavailable/);
});

test('a param\'s live timeline is pruned: reads stay right across 20,000 set/ramp pairs and stay as fast', () => {
  const p = page();
  const g = p.ctx().createGain();
  const batch = (from: number) => {
    const t0 = performance.now();
    for (let i = from; i < from + 1000; i++) {
      g.gain.setValueAtTime(0, i); g.gain.linearRampToValueAtTime(1, i + 1);
      p.advance(500);
      assert.equal(g.gain.value, 0.5);
      p.advance(500);
    }
    return performance.now() - t0;
  };
  const first = batch(0);
  for (let b = 1; b < 19; b++) batch(b * 1000);
  const last = batch(19000);
  assert.equal(g.gain.value, 1);
  assert.ok(last < first * 4 + 100, `the last 1000 pairs took ${last.toFixed(0)} ms against ${first.toFixed(0)} ms for the first`);
});

test('a pruned timeline still answers a ramp from the right start, and a setTarget from where it began', () => {
  const p = page();
  const g = p.ctx().createGain();
  g.gain.setValueAtTime(4, 0);
  g.gain.setValueAtTime(2, 1);
  g.gain.setTargetAtTime(0, 2, 1);
  p.advance(3000);
  g.gain.cancelScheduledValues(100); // a call at 3 s: the timeline is pruned here
  assert.ok(Math.abs(g.gain.value - 2 * Math.exp(-1)) < 1e-9, 'approaching from 2 since 2 s');
  p.advance(1000);
  assert.ok(Math.abs(g.gain.value - 2 * Math.exp(-2)) < 1e-9);
  const h = p.ctx().createGain();
  h.gain.setValueAtTime(1, 4);
  p.advance(500);
  h.gain.setValueAtTime(3, 4.5);
  h.gain.linearRampToValueAtTime(5, 6.5);
  p.advance(1000);
  assert.equal(h.gain.value, 4);
});

test('start takes no duration, stop needs a start, a second start throws, and loop set after start re-plans the natural end', async () => {
  const p = page();
  const c = p.ctx();
  const buf = await c.decodeAudioData(bytesOf(2000));
  const s = c.createBufferSource(); s.buffer = buf;
  assert.throws(() => s.stop(), /InvalidStateError/);
  assert.throws(() => s.start(0, 0, 1), /duration/);
  const n = p.score().events.length;
  s.start();
  assert.throws(() => s.start(), /InvalidStateError/);
  assert.equal(p.score().events.filter((e) => e.op === 'start').length, 1);
  assert.equal(p.score().events.length, n + 1);
  const fired: number[] = [];
  const l = c.createBufferSource(); l.buffer = buf; l.onended = () => fired.push(c.currentTime);
  l.start(); l.loop = true;
  p.advance(5000);
  assert.deepEqual(fired, []);
  l.stop(6);
  p.advance(2000);
  assert.deepEqual(fired, [6]);
  const back = c.createBufferSource(); back.buffer = buf; back.loop = true; const f2: number[] = []; back.onended = () => f2.push(c.currentTime);
  back.start(); back.loop = false;
  p.advance(3000);
  assert.deepEqual(f2, [9]); // made at 7 s, a 2 s buffer
});

test('a node of one context connected to another context, or to its destination, throws', () => {
  const p = page();
  const a = p.ctx(); const b = p.ctx();
  const ga = a.createGain();
  assert.throws(() => ga.connect(b.createGain()), /another context/);
  assert.throws(() => ga.connect(b.destination), /another context/);
  assert.doesNotThrow(() => ga.connect(a.createGain()));
  assert.doesNotThrow(() => ga.connect(a.destination));
});

test('pruning keeps what a cancel at now falls back to, and a cancel reaching back past what was pruned throws, naming it', () => {
  const p = page();
  const g = p.ctx().createGain();
  g.gain.setValueAtTime(0.7, 0);
  p.advance(1000);
  g.gain.setValueAtTime(0.2, 1);
  g.gain.cancelScheduledValues(1);
  assert.equal(g.gain.value, 0.7, 'the cancel at now falls back to the value set before it, as a browser does');
  p.advance(1000);
  g.gain.setValueAtTime(0.4, 2);
  p.advance(1000);
  g.gain.setValueAtTime(0.9, 3);
  assert.throws(() => g.gain.cancelScheduledValues(0.5), /score: .*cancelScheduledValues\(0\.5\)/);
});

test('faults: a read or write the recorder lacks, and a rejection, each land in the score with the page\'s time and the message', async () => {
  const p = page(class { async decodeAudioData() { throw new Error('bad file'); } });
  const c = p.ctx();
  assert.deepEqual(p.score().faults, []);
  p.advance(2500);
  assert.throws(() => c.createOscillator, /createOscillator/);
  assert.throws(() => { c.createGain().channelCount = 2; }, /channelCount/);
  p.advance(500);
  await assert.rejects(c.decodeAudioData(bytesOf(10)), /bad file/);
  p.win.__deckScore.mark();
  const f = p.score().faults;
  assert.deepEqual(f, [
    { t: 2.5, message: 'score: AudioContext has no "createOscillator"' },
    { t: 2.5, message: 'score: GainNode cannot set "channelCount"' },
    { t: 3, message: 'bad file' },
  ]);
  assert.equal(p.score().faults.length, 3, 'mark() does not clear the faults');
});

test('faults: the browser-copied errors and the guards are recorded too, once each', async () => {
  const p = page();
  p.win.crypto = {};
  const c = p.ctx();
  const s = c.createBufferSource();
  assert.throws(() => s.stop(), /InvalidStateError/);
  assert.throws(() => c.createGain().gain.setValueAtTime(Number.NaN, 0), /finite/);
  await assert.rejects(c.decodeAudioData(bytesOf(10)), /crypto\.subtle/);
  const m = p.score().faults.map((x) => x.message);
  assert.equal(m.length, 3);
  assert.match(m[0]!, /stop was called before start/);
  assert.match(m[1]!, /finite/);
  assert.match(m[2]!, /crypto\.subtle is unavailable/);
});

test('faults: a real mixer grown by one unrecorded member plays null, and the score names what the recorder refused', async () => {
  const p = page();
  /* The mixer's own call path: a context whose createBufferSource hands back a source that touches one member the recorder lacks, as a grown mixer would. */
  const makeContext = () => {
    const real = p.ctx();
    return new Proxy(real, {
      get(t, k) {
        if (k !== 'createBufferSource') return t[k];
        return () => { const src = t.createBufferSource(); void src.detune; return src; };
      },
    });
  };
  const mixer = createMixer({ makeContext, fetchBytes: async () => bytesOf(5000), now: () => 0 });
  mixer.setBus('game', { on: true, volume: 100 });
  assert.equal(await mixer.unlock(), true);
  const slot = { key: 'k', src: '/a.mp3', bus: 'game', caption: 'A', captionKind: 'incidental' } as const;
  assert.equal(await mixer.play(slot), null, 'the mixer swallows the throw, as it should for a player');
  const s = p.score();
  assert.equal(events(s, 'start').length, 0, 'and the take is silent');
  assert.equal(s.faults.length >= 1, true);
  assert.equal(s.faults[0]!.message, 'score: AudioBufferSourceNode has no "detune"');
  assert.throws(() => checkScore(s), /AudioBufferSourceNode has no "detune"/, 'and the camera fails the take');
});

test('a rejection that is not an Error is a fault whose message is what it rejected with, not "undefined"', async () => {
  const p = page(class { async decodeAudioData() { throw 'EncodingError: no codec'; } });
  await assert.rejects(p.ctx().decodeAudioData(bytesOf(10)));
  assert.deepEqual(p.score().faults.map((f) => f.message), ['EncodingError: no codec']);
});
