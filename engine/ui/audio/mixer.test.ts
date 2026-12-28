import assert from 'node:assert/strict';
import { describe, it, mock } from 'node:test';
import { createMixer, EDGE_MS, plateImpulse, plateModes } from './mixer.ts';
import * as mixerModule from './mixer.ts';
import type { SoundSlot } from './types.ts';

const finite = (n: number, what: string) => { if (!Number.isFinite(n)) throw new TypeError(`${what}: ${n} is not a finite number`); };
class FakeParam {
  cur = 1;
  log: string[] = [];
  targets: Array<[number, number, number]> = [];
  ramps: Array<[number, number]> = [];
  /** Like the real param, a non-finite value throws a TypeError. */
  get value(): number { return this.cur; }
  set value(v: number) { finite(v, 'value'); this.cur = v; }
  setValueAtTime(v: number, t: number) { finite(v, 'setValueAtTime'); this.cur = v; this.log.push(`set ${v} ${t}`); }
  cancelScheduledValues(t: number) { this.log.push(`cancel ${t}`); }
  linearRampToValueAtTime(v: number, t: number) { finite(v, 'linearRampToValueAtTime'); this.ramps.push([v, t]); this.log.push(`ramp ${v} ${t}`); }
  setTargetAtTime(v: number, t: number, c: number) { finite(v, 'setTargetAtTime'); this.targets.push([v, t, c]); this.log.push(`target ${v} ${t}`); }
}
type Ev = { type: 'set' | 'ramp' | 'target'; v: number; t: number; c: number; sched: number };
/**
 * A param that evaluates its timeline by the Web Audio spec's rules, for the cases the mixer uses: events ordered by time (ties in call order);
 * a ramp runs from the previous event's time and value to its own; a target approaches exponentially from the value where it starts;
 * cancelScheduledValues(t) drops every event at or after t (a ramp still in progress is dropped whole). `value` is the level last rendered, as
 * in a browser: it moves when the clock moves or an event is set, never when events are cancelled, so a read after a cancel is still the level heard.
 */
class EvalParam extends FakeParam {
  events: Ev[] = [];
  rendered = 1;
  clock: { currentTime: number };
  constructor(clock: { currentTime: number }) { super(); this.clock = clock; }
  override get value(): number { return this.rendered; }
  override set value(v: number) { finite(v, 'value'); this.push('set', v, this.clock.currentTime, 0); }
  push(type: Ev['type'], v: number, t: number, c: number) {
    this.events.push({ type, v, t, c, sched: this.clock.currentTime });
    this.render();
  }
  render() { this.rendered = this.at(this.clock.currentTime); }
  override setValueAtTime(v: number, t: number) { finite(v, 'setValueAtTime'); this.push('set', v, t, 0); }
  override linearRampToValueAtTime(v: number, t: number) { finite(v, 'linearRampToValueAtTime'); this.push('ramp', v, t, 0); }
  override setTargetAtTime(v: number, t: number, c: number) { finite(v, 'setTargetAtTime'); this.push('target', v, t, c); }
  override cancelScheduledValues(t: number) { this.events = this.events.filter((e) => e.t < t); }
  /** The level the param has at time `T`, by the timeline as it stands now. */
  at(T: number): number {
    type Seg = { start: number; to: number; t: number; c: number };
    const seg = (s: Seg, x: number) => (s.c === 0 ? s.start : s.to + (s.start - s.to) * Math.exp(-(x - s.t) / s.c));
    const evs = [...this.events].sort((a, b) => a.t - b.t);
    let cur: Seg = { start: 1, to: 1, t: -Infinity, c: 0 };
    for (let i = 0; i < evs.length; i++) {
      const e = evs[i]!;
      if (e.t > T) {
        if (e.type !== 'ramp') break;
        const t0 = i > 0 ? evs[i - 1]!.t : e.sched;
        const v0 = seg(cur, t0);
        return t0 >= e.t ? e.v : v0 + (e.v - v0) * ((T - t0) / (e.t - t0));
      }
      cur = e.type === 'target' ? { start: seg(cur, e.t), to: e.v, t: e.t, c: e.c } : { start: e.v, to: e.v, t: e.t, c: 0 };
    }
    return seg(cur, T);
  }
}
class FakeGain {
  gain: FakeParam;
  constructor(gain: FakeParam = new FakeParam()) { this.gain = gain; }
  disconnected = false;
  /** The node this gain was connected to: a bus gain's is the output. */
  to: unknown;
  /** Every node it was connected to, in order. */
  tos: unknown[] = [];
  /** The nodes a targeted disconnect dropped (a bare one sets `disconnected`). */
  droppedTos: unknown[] = [];
  connect(to?: unknown) { this.to = to; this.tos.push(to); }
  disconnect(to?: unknown) { if (to === undefined) this.disconnected = true; else this.droppedTos.push(to); }
}
class FakeFilter {
  type = 'lowpass';
  frequency = new FakeParam();
  Q = new FakeParam();
  to: unknown;
  disconnected = false;
  connect(to?: unknown) { this.to = to; }
  disconnect() { this.disconnected = true; }
}
class FakeConvolver {
  buffer: unknown = null;
  normalize = false; // not the browser's default, so a test sees the mixer set it
  to: unknown;
  disconnected = false;
  connect(to?: unknown) { this.to = to; }
  disconnect() { this.disconnected = true; }
}
class FakeCompressor {
  threshold = { value: 0 };
  knee = { value: 0 };
  ratio = { value: 0 };
  attack = { value: 0 };
  release = { value: 0 };
  to: unknown;
  connect(to?: unknown) { this.to = to; }
  disconnect() {}
}
class FakeSource {
  buffer: { duration: number } | null = null;
  loop = false;
  /** Every assignment to `loopStart` and `loopEnd`, in order, so "never assigned" can be told from "assigned 0". */
  loopAssigned: Array<['loopStart' | 'loopEnd', number]> = [];
  loopStartValue = 0;
  loopEndValue = 0;
  get loopStart() { return this.loopStartValue; }
  set loopStart(v: number) { this.loopStartValue = v; this.loopAssigned.push(['loopStart', v]); }
  get loopEnd() { return this.loopEndValue; }
  set loopEnd(v: number) { this.loopEndValue = v; this.loopAssigned.push(['loopEnd', v]); }
  started = false;
  stoppedAt: number | undefined;
  stops = 0;
  disconnects = 0;
  onended: (() => void) | null = null;
  /** A test deletes it to make a context that cannot change a source's rate. */
  playbackRate?: FakeParam = new FakeParam();
  /** The node this source was connected to: its voice's gain. */
  to: unknown;
  connect(to?: unknown) { this.to = to; }
  disconnect() { this.disconnects += 1; }
  start() { this.started = true; }
  stop(when?: number) { this.stops += 1; this.stoppedAt = when ?? 0; }
}
class FakeMediaSource {
  el: unknown;
  /** Every node it feeds; a targeted disconnect drops one, a bare one drops all, as the real node's does. */
  targets = new Set<unknown>();
  /** The node it was last connected to. */
  get to(): unknown { return [...this.targets].at(-1); }
  /** Whether the element was unmuted by the time this source was connected on: it must not be before. */
  mutedAtConnect: boolean | undefined;
  constructor(el: unknown) { this.el = el; }
  connect(to?: unknown) { this.targets.add(to); this.mutedAtConnect = (this.el as { muted: boolean }).muted; }
  disconnect(to?: unknown) { if (to === undefined) this.targets.clear(); else this.targets.delete(to); }
}
class FakeContext {
  now = 10;
  /** True once a test wants every gain to evaluate its timeline (EvalParam). */
  timeline = false;
  evals: EvalParam[] = [];
  get currentTime() { return this.now; }
  set currentTime(t: number) { this.now = t; for (const p of this.evals) p.render(); }
  destination = {};
  gains: FakeGain[] = [];
  sources: FakeSource[] = [];
  decoded = 0;
  failDecode = false;
  compressors: FakeCompressor[] = [];
  /** Set by a test to make the method throw; a test deletes the method itself for a context with none (an old WebKit). */
  throwCompressor = false;
  createDynamicsCompressor?: () => FakeCompressor = () => {
    if (this.throwCompressor) throw new Error('no compressor');
    const c = new FakeCompressor();
    this.compressors.push(c);
    return c;
  };
  resume = mock.fn(async () => {});
  suspend = mock.fn(async () => {});
  createGain() {
    let p: FakeParam | undefined;
    if (this.timeline) { const e = new EvalParam(this); this.evals.push(e); p = e; }
    const g = new FakeGain(p);
    this.gains.push(g);
    return g;
  }
  createBufferSource() { const s = new FakeSource(); this.sources.push(s); return s; }
  sampleRate = 48000;
  filters: FakeFilter[] = [];
  convolvers: FakeConvolver[] = [];
  /** Every buffer made: its channel count, length and rate, and the channels. A test deletes the three `create` methods for a context with none. */
  madeBuffers: Array<{ channels: number; length: number; rate: number; data: Float32Array[]; getChannelData(i: number): Float32Array }> = [];
  createBiquadFilter?: () => FakeFilter = () => { const f = new FakeFilter(); this.filters.push(f); return f; };
  createConvolver?: () => FakeConvolver = () => { const c = new FakeConvolver(); this.convolvers.push(c); return c; };
  createBuffer?: (channels: number, length: number, rate: number) => unknown = (channels, length, rate) => {
    const data = Array.from({ length: channels }, () => new Float32Array(length));
    const b = { channels, length, rate, data, getChannelData: (i: number) => data[i]! };
    this.madeBuffers.push(b);
    return b;
  };
  mediaSources: FakeMediaSource[] = [];
  /** Set by a test to make the call throw; a test deletes the method itself for a context with none. */
  throwMedia = false;
  createMediaElementSource?: (el: unknown) => FakeMediaSource = (el) => {
    if (this.throwMedia) throw new Error('InvalidStateError');
    if (this.mediaSources.some((s) => s.el === el)) throw new Error('InvalidStateError: already connected');
    const s = new FakeMediaSource(el); this.mediaSources.push(s); return s;
  };
  /** Like the real one, it detaches the bytes it is given: handed the same ArrayBuffer twice, it rejects. */
  consumed = new WeakSet<ArrayBuffer>();
  async decodeAudioData(b: ArrayBuffer) {
    if (this.consumed.has(b)) throw new Error('DataCloneError: the ArrayBuffer is detached');
    this.consumed.add(b);
    this.decoded += 1;
    if (this.failDecode) throw new Error('bad audio');
    return { duration: 1.5 };
  }
}

const slot = (key: string, extra: Partial<SoundSlot> = {}): SoundSlot => ({ key, src: `/${key}.mp3`, bus: 'game', caption: key, captionKind: 'important', ...extra });
const boo = slot('boo');
const cheer = slot('cheer');

let ctx: FakeContext;
/** The mixer's clock in milliseconds, which a test moves. */
let clock = 0;
let makeContext: ReturnType<typeof mock.fn<() => FakeContext>>;
let fetchBytes: ReturnType<typeof mock.fn<(src: string) => Promise<ArrayBuffer>>>;
function make() {
  ctx = new FakeContext();
  makeContext = mock.fn(() => ctx);
  fetchBytes = mock.fn(async (_src: string) => new ArrayBuffer(8));
  clock = 0;
  return createMixer({ makeContext, fetchBytes, now: () => clock } as never);
}
describe('mixer', () => {
  it('1. before unlock, play returns null and makes no context', async () => {
    const m = make();
    m.setBus('game', { on: true, volume: 100 });
    assert.equal(await m.play(boo), null);
    assert.equal(makeContext.mock.callCount(), 0);
    assert.equal(fetchBytes.mock.callCount(), 0);
    await m.unlock();
    assert.equal(makeContext.mock.callCount(), 1);
    await m.unlock();
    assert.equal(makeContext.mock.callCount(), 1);
    assert.ok(ctx.resume.mock.callCount() > 0);
  });

  it('1a. unlocked() is false until the first unlock, and onUnlock tells each listener once, at the first unlock only', async () => {
    const m = make();
    const told: string[] = [];
    m.onUnlock(() => told.push('a'));
    const stopped = m.onUnlock(() => told.push('b'));
    stopped();
    assert.equal(m.unlocked(), false);
    assert.deepEqual(told, []);
    await m.unlock();
    assert.equal(m.unlocked(), true);
    assert.deepEqual(told, ['a']);
    await m.unlock();
    assert.deepEqual(told, ['a']);
  });

  it('1a. a listener added after the unlock is not told, and a throwing listener does not keep the others from hearing', async () => {
    const m = make();
    const told: string[] = [];
    m.onUnlock(() => { throw new Error('a listener that fails'); });
    m.onUnlock(() => told.push('second'));
    await m.unlock();
    m.onUnlock(() => told.push('late'));
    assert.deepEqual(told, ['second']);
  });

  it('1b. a loop asked before the unlock makes no context and no source, and starts at the unlock', async () => {
    const m = make();
    m.setBus('game', { on: true, volume: 100 });
    const pending = m.loop(slot('build', { loop: true }));
    for (let i = 0; i < 8; i++) await Promise.resolve();
    assert.equal(makeContext.mock.callCount(), 0);
    assert.equal(fetchBytes.mock.callCount(), 0);
    await m.unlock();
    const h = await pending;
    assert.notEqual(h, null);
    assert.equal(ctx.sources.length, 1);
    assert.equal(ctx.sources[0]!.loop, true);
    assert.equal(ctx.sources[0]!.started, true);
  });

  it('1c. a loop asked before the unlock whose cancelled() turns true makes no source at the unlock', async () => {
    const m = make();
    m.setBus('game', { on: true, volume: 100 });
    let cancelled = false;
    const pending = m.loop(slot('build', { loop: true }), { cancelled: () => cancelled });
    cancelled = true;
    await m.unlock();
    assert.equal(await pending, null);
    assert.equal(ctx.sources.length, 0);
  });

  it('1d. a loop asked before the unlock on a bus that is off answers null at once', async () => {
    const m = make();
    assert.equal(await m.loop(slot('build', { loop: true })), null);
    assert.equal(makeContext.mock.callCount(), 0);
    await m.unlock();
    assert.equal(ctx.sources.length, 0);
  });

  it('1e. a loop asked before the unlock, on a bus turned off before the unlock, answers null at the unlock', async () => {
    const m = make();
    m.setBus('game', { on: true, volume: 100 });
    const pending = m.loop(slot('build', { loop: true }));
    m.setBus('game', { on: false, volume: 100 });
    await m.unlock();
    assert.equal(await pending, null);
    assert.equal(ctx.sources.length, 0);
  });

  it('1f. waiters whose cancelled() is true are dropped at the next request', async () => {
    const m = make();
    m.setBus('game', { on: true, volume: 100 });
    const flags = Array.from({ length: 10 }, () => ({ cancelled: false, asked: 0 }));
    const pending = flags.map((f, i) => m.loop(slot(`b${i}`, { loop: true }), { cancelled: () => { f.asked += 1; return f.cancelled; } }));
    for (const f of flags.slice(1)) f.cancelled = true;
    for (const f of flags) f.asked = 0;
    const last = m.loop(slot('last', { loop: true }));
    /* The request that came in asked every waiter once (counted from here), and dropped the nine that were cancelled. */
    assert.deepEqual(flags.map((f) => f.asked), [1, 1, 1, 1, 1, 1, 1, 1, 1, 1]);
    await m.unlock();
    const handles = await Promise.all([...pending, last]);
    assert.equal(ctx.sources.length, 2);
    assert.deepEqual(handles.map((h) => h !== null), [true, false, false, false, false, false, false, false, false, false, true]);
    /* The dropped nine were not asked again at the unlock: only the live waiter was. */
    assert.deepEqual(flags.map((f) => f.asked), [2, 1, 1, 1, 1, 1, 1, 1, 1, 1]);
  });

  it('2. an off bus returns null and fetches nothing; turned on later it fetches on first play', async () => {
    const m = make();
    await m.unlock();
    assert.equal(await m.play(boo), null);
    assert.equal(fetchBytes.mock.callCount(), 0);
    m.setBus('game', { on: true, volume: 50 });
    assert.deepEqual(await m.play(boo), { lengthMs: 1500 });
    assert.equal(fetchBytes.mock.callCount(), 1);
    assert.equal(ctx.sources[0]?.started, true);
  });

  it('3. fetches and decodes once; a failure returns null and is retried; it never throws', async () => {
    const m = make();
    await m.unlock();
    m.setBus('game', { on: true, volume: 100 });
    await m.play(boo);
    await m.play(boo);
    await Promise.all([m.play(cheer), m.play(cheer)]);
    assert.equal(fetchBytes.mock.callCount(), 2);
    assert.equal(ctx.decoded, 2);
    const bad = slot('bad');
    fetchBytes.mock.mockImplementationOnce(async () => { throw new Error('404'); });
    assert.equal(await m.play(bad), null);
    ctx.failDecode = true;
    assert.equal(await m.play(bad), null);
    ctx.failDecode = false;
    assert.deepEqual(await m.play(bad), { lengthMs: 1500 });
    assert.equal(fetchBytes.mock.calls.filter((c) => c.arguments[0] === '/bad.mp3').length, 3);
  });

  it('4. a bus gain is volume over 100; off sets 0 and stops its loops', async () => {
    const m = make();
    await m.unlock();
    m.setBus('game', { on: true, volume: 40 });
    await m.play(boo);
    const busGain = ctx.gains[0]!;
    assert.ok(Math.abs((busGain.gain.value) - 0.4) < 1e-9);
    const h = await m.loop(slot('build', { loop: true }));
    assert.notEqual(h, null);
    const src = ctx.sources[ctx.sources.length - 1]!;
    assert.equal(src.loop, true);
    m.setBus('game', { on: false, volume: 40 });
    assert.equal(busGain.gain.targets.at(-1)![0], 0);
    assert.notEqual(src.stoppedAt, undefined);
    m.setBus('game', { on: true, volume: 100 });
    assert.equal(busGain.gain.targets.at(-1)![0], 1);
  });

  it('5. a sound in a group fades the group current out; other groups and none overlap', async () => {
    const m = make();
    await m.unlock();
    m.setBus('game', { on: true, volume: 100 });
    await m.play(boo, { group: 'g', fadeMs: 500 });
    const first = ctx.sources[0]!;
    const firstVoice = ctx.gains[1]!;
    await m.play(cheer, { group: 'g', fadeMs: 500 });
    assert.ok(Math.abs(first.stoppedAt! - 10.5) < 1e-9);
    assert.deepEqual(firstVoice.gain.ramps.at(-1), [0, 10.5]);
    const second = ctx.sources[1]!;
    await m.play(boo, { group: 'h', fadeMs: 500 });
    await m.play(boo);
    assert.equal(second.stoppedAt, undefined);
  });

  it('6. a loop at gain 0 keeps its source but is silent; stop fades and disconnects', async () => {
    const m = make();
    await m.unlock();
    m.setBus('game', { on: true, volume: 100 });
    const h = (await m.loop(slot('build', { loop: true })))!;
    const src = ctx.sources[0]!;
    const voice = ctx.gains[1]!;
    h.setGain(0);
    assert.equal(voice.gain.targets.at(-1)![0], 0);
    assert.equal(src.stoppedAt, undefined);
    h.setGain(0.7);
    assert.ok(Math.abs((voice.gain.targets.at(-1)![0]) - 0.7) < 1e-9);
    h.stop(300);
    assert.ok(Math.abs(src.stoppedAt! - 10.3) < 1e-9);
    assert.deepEqual(voice.gain.ramps.at(-1), [0, 10.3]);
    src.onended?.();
    assert.equal(voice.disconnected, true);
  });

  it('7. suspend and resume call the context own', async () => {
    const m = make();
    await m.unlock();
    await m.suspend();
    assert.equal(ctx.suspend.mock.callCount(), 1);
    ctx.resume.mock.resetCalls();
    await m.resume();
    assert.equal(ctx.resume.mock.callCount(), 1);
  });

  it('8. a replaced voice has its pending ramps cancelled before its fade-out, and the new voice ramps in from 0', async () => {
    const m = make();
    await m.unlock();
    m.setBus('game', { on: true, volume: 100 });
    ctx.decodeAudioData = (async () => ({ duration: 4 })) as never; // long enough that a 2s fade-in is not clamped to half the file
    await m.play(boo, { group: 'g', fadeMs: 2000 });
    const oldVoice = ctx.gains[1]!;
    assert.deepEqual(oldVoice.gain.log.slice(0, 2), ['set 0 10', 'ramp 1 12']);
    ctx.currentTime = 10.5;
    await m.play(cheer, { group: 'g', fadeMs: 2000 });
    const log = oldVoice.gain.log;
    const cancel = log.indexOf('cancel 10.5');
    assert.ok(cancel > 1, 'cancelled after the fade-in was scheduled');
    assert.ok(log.indexOf('ramp 0 12.5') > cancel, 'fade-out ramps after the cancel');
    const newVoice = ctx.gains[2]!;
    assert.deepEqual(newVoice.gain.log.slice(0, 2), ['set 0 10.5', 'ramp 1 12.5']);
  });

  it('6b. a loop starts at gain 0, so it is silent until its owner raises it', async () => {
    const m = make();
    await m.unlock();
    m.setBus('game', { on: true, volume: 100 });
    await m.loop(slot('build', { loop: true }));
    assert.equal(ctx.gains[1]!.gain.value, 0);
    assert.equal(ctx.sources[0]!.started, true);
  });

  it('6c. a loop cancelled before it resolves never starts a source and never replaces its group', async () => {
    const m = make();
    await m.unlock();
    m.setBus('game', { on: true, volume: 100 });
    await m.loop(slot('build', { loop: true }), { group: 'g' });
    const first = ctx.sources[0]!;
    let cancelled = false;
    const pending = m.loop(slot('build2', { loop: true }), { group: 'g', cancelled: () => cancelled });
    cancelled = true;
    assert.equal(await pending, null);
    assert.equal(ctx.sources.length, 1, 'no second source was made');
    assert.equal(first.stoppedAt, undefined, 'the group\'s loop was not replaced');
  });

  it('9. setGain cancels what was scheduled before it targets', async () => {
    const m = make();
    await m.unlock();
    m.setBus('game', { on: true, volume: 100 });
    const h = (await m.loop(slot('build', { loop: true })))!;
    h.setGain(0.5);
    const log = ctx.gains[1]!.gain.log;
    assert.deepEqual(log.slice(-3), ['cancel 10', 'set 0 10', 'target 0.5 10']);
  });

  it('10c. a context running at once is unlocked though its resume() later rejects, with no unhandled rejection; a resume() returning nothing does not throw', async () => {
    const seen: unknown[] = [];
    const on = (e: unknown) => { seen.push(e); };
    process.on('unhandledRejection', on);
    try {
      const m = make();
      (ctx as { state?: string }).state = 'running';
      ctx.resume = mock.fn(() => Promise.reject(new Error('late refusal')));
      assert.equal(await m.unlock(), true);
      for (let i = 0; i < 5; i++) await new Promise((r) => setImmediate(r));
      assert.deepEqual(seen, [], 'the rejected resume is handled');
      const legacy = make();
      (ctx as { state?: string }).state = 'running';
      ctx.resume = mock.fn(() => undefined as unknown as Promise<void>);
      assert.equal(await legacy.unlock(), true);
    } finally { process.off('unhandledRejection', on); }
  });

  it('10b. two unlock() calls make one context and resume twice, and the first resolves true once the second resume resolves', async () => {
    const m = make();
    const resolvers: Array<() => void> = [];
    ctx.resume = mock.fn(() => new Promise<void>((r) => { resolvers.push(r); }));
    let first: boolean | undefined;
    const a = m.unlock().then((v) => { first = v; });
    const b = m.unlock();
    await Promise.resolve();
    assert.equal(makeContext.mock.callCount(), 1, 'one context');
    assert.equal(ctx.resume.mock.callCount(), 2, 'resume asked for each time');
    assert.equal(first, undefined, 'still waiting');
    resolvers[1]!();
    assert.equal(await b, true);
    for (let i = 0; i < 5; i++) await Promise.resolve();
    assert.equal(first, true, 'the first is settled by the second resume');
  });

  it('10. a rejected resume leaves the mixer locked, and a later unlock can unlock it', async () => {
    const m = make();
    ctx.resume = mock.fn(async () => { throw new Error('blocked'); });
    m.setBus('game', { on: true, volume: 100 });
    assert.equal(await m.unlock(), false, 'a refused resume says it is still locked');
    assert.equal(await m.play(boo), null);
    /* A loop waits through the refused resume (it is no unlock), and starts at the one that works. */
    const waiting = m.loop(boo);
    assert.equal(fetchBytes.mock.callCount(), 0);
    ctx.resume = mock.fn(async () => {});
    assert.equal(await m.unlock(), true, 'a resume that resolves says it is unlocked');
    assert.notEqual(await waiting, null);
    assert.equal(makeContext.mock.callCount(), 1);
    assert.deepEqual(await m.play(boo), { lengthMs: 1500 });
  });

  it('11. a stopped loop leaves its group, and a loop faded out by its group stops answering setGain', async () => {
    const m = make();
    await m.unlock();
    m.setBus('game', { on: true, volume: 100 });
    const l1 = (await m.loop(slot('build', { loop: true }), { group: 'g' }))!;
    const v1 = ctx.gains[1]!;
    l1.stop(0);
    await m.play(boo, { group: 'g', fadeMs: 100 });
    assert.ok(Math.abs(ctx.sources[0]!.stoppedAt! - 10.008) < 1e-9, 'the stopped loop is not stopped again by the group');
    assert.equal(v1.gain.log.filter((l) => l.startsWith('ramp')).length, 1, 'a loop has no ramp in, so its one ramp is the ramp out');
    const l2 = (await m.loop(slot('build2', { loop: true }), { group: 'g' }))!;
    const v2 = ctx.gains[3]!;
    await m.play(cheer, { group: 'g', fadeMs: 100 });
    const before = v2.gain.log.length;
    l2.setGain(0.9);
    assert.equal(v2.gain.log.length, before);
  });

  it('12. decodes with a legacy context whose decodeAudioData only calls its callbacks', async () => {
    const m = make();
    ctx.decodeAudioData = ((_b: ArrayBuffer, ok?: (b: { duration: number }) => void) => { ok?.({ duration: 2 }); }) as never;
    await m.unlock();
    m.setBus('game', { on: true, volume: 100 });
    assert.deepEqual(await m.play(boo), { lengthMs: 2000 });
    ctx.decodeAudioData = ((_b: ArrayBuffer, _ok?: unknown, fail?: (e: unknown) => void) => { fail?.(new Error('bad')); }) as never;
    assert.equal(await m.play(cheer), null);
  });

  it('13. a loop reports why it stopped: its bus going off, its group replacing it, or its own stop', async () => {
    const m = make();
    await m.unlock();
    m.setBus('game', { on: true, volume: 100 });
    const stops: string[] = [];
    const looping = slot('build', { loop: true });
    await m.loop(looping, { onStop: (r) => stops.push(`a:${r}`) });
    m.setBus('game', { on: false, volume: 100 });
    m.setBus('game', { on: true, volume: 100 });
    await m.loop(looping, { group: 'g', onStop: (r) => stops.push(`b:${r}`) });
    await m.loop(looping, { group: 'g' });
    const c = (await m.loop(looping, { onStop: (r) => stops.push(`c:${r}`) }))!;
    c.stop(0);
    c.stop(0);
    assert.deepEqual(stops, ['a:bus', 'b:replaced', 'c:stopped']);
  });

  const near = (a: number, b: number, tol = 1e-9) => Math.abs(a - b) < tol;
  /** The `[value, time]` pairs a param was told with `set` (setValueAtTime) and `ramp` (linearRampToValueAtTime). */
  const marks = (g: FakeGain, kind: 'set' | 'ramp'): Array<[number, number]> => g.gain.log
    .filter((l) => l.startsWith(`${kind} `)).map((l) => l.split(' ').slice(1).map(Number) as [number, number]);
  const longer = (seconds: number) => { ctx.decodeAudioData = (async () => ({ duration: seconds })) as never; };
  const EDGE = EDGE_MS / 1000;

  it('14. a play in no group starts its voice at 0 and ramps to its level over EDGE_MS, never setting a level at the start', async () => {
    const m = make();
    await m.unlock();
    m.setBus('game', { on: true, volume: 100 });
    await m.play(boo);
    const voice = ctx.gains[1]!;
    assert.equal(EDGE_MS, 8);
    assert.deepEqual(marks(voice, 'set')[0], [0, 10]);
    const rampIn = marks(voice, 'ramp')[0]!;
    assert.equal(rampIn[0], 1);
    assert.ok(near(rampIn[1], 10 + EDGE));
    assert.deepEqual(marks(voice, 'set').filter(([v, t]) => t === 10 && v !== 0), []);
  });

  it('15. a play with fadeMs 0 in a group ramps in over EDGE_MS, and the voice it replaces ramps out over EDGE_MS', async () => {
    const m = make();
    await m.unlock();
    m.setBus('game', { on: true, volume: 100 });
    await m.play(boo, { group: 'g', fadeMs: 0 });
    const oldVoice = ctx.gains[1]!;
    await m.play(cheer, { group: 'g', fadeMs: 0 });
    const newVoice = ctx.gains[2]!;
    assert.ok(near(marks(newVoice, 'ramp')[0]![1], 10 + EDGE), 'the new voice ramps in');
    assert.ok(near(marks(oldVoice, 'ramp').at(-1)![1], 10 + EDGE), 'the old voice ramps out');
    assert.equal(marks(oldVoice, 'ramp').at(-1)![0], 0);
    assert.ok(near(ctx.sources[0]!.stoppedAt!, 10 + EDGE), 'and its source stops after the ramp, not at once');
  });

  it('16. a tail of 250ms of a 2-second buffer holds the level to 1.75s and ramps to 0 at 2s; a long, short or no tail is bounded', async () => {
    const m = make();
    await m.unlock();
    m.setBus('game', { on: true, volume: 100 });
    longer(2);
    await m.play(boo, { tailMs: 250 });
    const v1 = ctx.gains[1]!;
    assert.ok(near(marks(v1, 'set').at(-1)![1], 11.75) && marks(v1, 'set').at(-1)![0] === 1);
    assert.deepEqual(marks(v1, 'ramp').at(-1), [0, 12]);
    await m.play(boo, { tailMs: 2 });
    await m.play(boo);
    for (const v of [ctx.gains[2]!, ctx.gains[3]!]) {
      assert.ok(near(marks(v, 'set').at(-1)![1], 12 - EDGE), 'a tail under EDGE_MS, or none, ramps over the last EDGE_MS');
      assert.deepEqual(marks(v, 'ramp').at(-1), [0, 12]);
    }
  });

  it('16b. a tail longer than the buffer never steps to a level at the start: it ramps up, then down to 0 at the end', async () => {
    const m = make();
    await m.unlock();
    m.setBus('game', { on: true, volume: 100 });
    longer(2);
    await m.play(boo, { tailMs: 5000 });
    const v = ctx.gains[1]!;
    const rampIn = marks(v, 'ramp')[0]!;
    assert.equal(rampIn[0], 1);
    assert.deepEqual(marks(v, 'set').filter(([lv, t]) => lv !== 0 && t < rampIn[1] - 1e-9), [], 'no level is set before the ramp-in ends');
    assert.ok(marks(v, 'set').filter(([lv]) => lv !== 0).every(([, t]) => t >= rampIn[1] - 1e-9));
    assert.ok(rampIn[1] <= 11 + 1e-9, 'the ramp-in ends by the middle of the buffer');
    assert.deepEqual(marks(v, 'ramp').at(-1), [0, 12]);
  });

  it('16c. a buffer shorter than fade-in plus tail: the ramp-in ends by the middle, the tail starts there, and 0 is reached at the end', async () => {
    const m = make();
    await m.unlock();
    m.setBus('game', { on: true, volume: 100 });
    longer(0.3);
    await m.play(boo, { group: 'g', fadeMs: 250, tailMs: 250 });
    const v = ctx.gains[1]!;
    const rampIn = marks(v, 'ramp')[0]!;
    assert.equal(rampIn[0], 1);
    assert.ok(rampIn[1] <= 10.15 + 1e-9, 'the ramp-in ends no later than the middle');
    assert.ok(near(marks(v, 'set').at(-1)![1], rampIn[1]) && marks(v, 'set').at(-1)![0] === 1, 'the tail starts at the ramp-in end');
    assert.deepEqual(marks(v, 'set').filter(([lv, t]) => lv !== 0 && t < rampIn[1] - 1e-9), []);
    assert.ok(near(marks(v, 'ramp').at(-1)![1], 10.3) && marks(v, 'ramp').at(-1)![0] === 0);
  });

  it('16d. a play at a rate sets the source\'s rate, and its ramps, its tail and its answered length are of the file as heard at that rate', async () => {
    const m = make();
    await m.unlock();
    m.setBus('game', { on: true, volume: 100 });
    longer(2);
    const r = await m.play(boo, { rate: 1.25, tailMs: 250 });
    assert.deepEqual(r, { lengthMs: 1600 });
    assert.equal(ctx.sources[0]!.playbackRate!.value, 1.25);
    const v = ctx.gains[1]!;
    assert.deepEqual(marks(v, 'ramp').at(-1), [0, 11.6]);
    assert.ok(near(marks(v, 'set').at(-1)![1], 11.35), 'the tail is the same 250 ms of real time');
  });

  it('16e. a rate that is not a finite number above 0 plays at 1, and a context whose sources have no rate plays at 1', async () => {
    const m = make();
    await m.unlock();
    m.setBus('game', { on: true, volume: 100 });
    longer(2);
    for (const rate of [0, -1, NaN, Infinity]) {
      assert.deepEqual(await m.play(boo, { rate }), { lengthMs: 2000 }, `rate ${rate}`);
      assert.equal(ctx.sources.at(-1)!.playbackRate!.value, 1, `rate ${rate} leaves the source at 1`);
    }
    const make1 = ctx.createBufferSource.bind(ctx);
    ctx.createBufferSource = () => { const s = make1(); delete s.playbackRate; return s; };
    assert.deepEqual(await m.play(boo, { rate: 1.25 }), { lengthMs: 2000 });
  });

  it('17. a voice replaced during its tail has the tail\'s ramp cancelled before its fade-out', async () => {
    const m = make();
    await m.unlock();
    m.setBus('game', { on: true, volume: 100 });
    await m.play(boo, { group: 'g', fadeMs: 100, tailMs: 500 });
    const oldVoice = ctx.gains[1]!;
    ctx.currentTime = 11.2;
    await m.play(cheer, { group: 'g', fadeMs: 100 });
    const log = oldVoice.gain.log;
    const tailRamp = log.indexOf('ramp 0 11.5');
    const cancel = log.indexOf('cancel 11.2');
    assert.ok(tailRamp > -1 && cancel > tailRamp, 'cancelled after the tail was scheduled');
    assert.ok(log.findIndex((l, i) => i > cancel && l.startsWith('ramp 0 ') && Math.abs(Number(l.split(' ')[2]) - 11.3) < 1e-9) > cancel, 'the fade-out ramps after the cancel');
  });

  it('18b. a play\'s own gain multiplies the slot\'s, one that is not a finite number above 0 is 1, and one above 1 is 1', async () => {
    const m = make();
    await m.unlock();
    m.setBus('game', { on: true, volume: 100 });
    const level = async (gain: unknown, s = slot('quiet', { gain: 0.5 })) => {
      await m.play(s, { gain } as never);
      return marks(ctx.gains.at(-1)!, 'ramp')[0]![0];
    };
    assert.ok(near(await level(0.4), 0.2), 'a play at 0.4 over a slot at 0.5');
    for (const g of [0, -1, Number.NaN, Number.POSITIVE_INFINITY, 'loud', undefined]) assert.equal(await level(g), 0.5, `${String(g)} reads 1`);
    assert.equal(await level(3), 0.5, 'above 1 reads 1');
    assert.equal(await level(1), 0.5);
  });

  it('18. a slot\'s gain multiplies its level, and a loop\'s setGain clamps the caller\'s 0 to 1 before it multiplies', async () => {
    const m = make();
    await m.unlock();
    m.setBus('game', { on: true, volume: 100 });
    await m.play(slot('quiet', { gain: 0.5 }));
    assert.equal(marks(ctx.gains[1]!, 'ramp')[0]![0], 0.5);
    const h = (await m.loop(slot('build', { loop: true, gain: 0.5 })))!;
    h.setGain(0.4);
    assert.ok(near(ctx.gains[2]!.gain.targets.at(-1)![0], 0.2));
    const h4 = (await m.loop(slot('loud', { loop: true, gain: 4 })))!;
    h4.setGain(1);
    assert.equal(ctx.gains[3]!.gain.targets.at(-1)![0], 4);
    h4.setGain(7);
    assert.equal(ctx.gains[3]!.gain.targets.at(-1)![0], 4, 'the clamp is on the caller\'s value');
  });

  it('19. setBus on a bus whose node exists moves its gain with setTargetAtTime, never by setting value; the first busNode sets value', async () => {
    const m = make();
    await m.unlock();
    m.setBus('game', { on: true, volume: 40 });
    await m.play(boo);
    const bus = ctx.gains[0]!;
    assert.ok(near(bus.gain.value, 0.4), 'the first busNode sets value');
    m.setBus('game', { on: true, volume: 80 });
    assert.ok(near(bus.gain.value, 0.4), 'value is not set again');
    assert.deepEqual(bus.gain.log.slice(-3), ['cancel 10', 'set 0.4 10', 'target 0.8 10']);
    assert.equal(bus.gain.targets.at(-1)![2], 0.015);
    m.setBus('game', { on: false, volume: 80 });
    assert.equal(bus.gain.targets.at(-1)![0], 0);
  });

  it('20. a slot with no gain is gain 1, and a gain that is not a finite number above 0 is read as 1', async () => {
    const m = make();
    await m.unlock();
    m.setBus('game', { on: true, volume: 100 });
    let i = 1;
    for (const g of [undefined, 0, -2, Number.NaN, Number.POSITIVE_INFINITY, '0.5' as unknown as number]) {
      await m.play(slot(`s${i}`, g === undefined ? {} : { gain: g }));
      assert.equal(marks(ctx.gains[i]!, 'ramp')[0]![0], 1, `gain ${String(g)}`);
      i += 1;
    }
  });

  it('21. a play replaced with less than the fade left ramps to 0 by its buffer\'s natural end, not past it', async () => {
    const m = make();
    await m.unlock();
    m.setBus('game', { on: true, volume: 100 });
    longer(2);
    await m.play(boo, { group: 'g', fadeMs: 250 });
    const oldVoice = ctx.gains[1]!;
    ctx.currentTime = 11.9;
    await m.play(cheer, { group: 'g', fadeMs: 250 });
    assert.deepEqual(marks(oldVoice, 'ramp').at(-1), [0, 12], 'the ramp ends at the natural end, not at 12.15');
    assert.ok(near(ctx.sources[0]!.stoppedAt!, 12));
  });

  it('22. with less than EDGE_MS left, or the natural end already past, the fade-out still takes EDGE_MS and the source is stopped once', async () => {
    const m = make();
    await m.unlock();
    m.setBus('game', { on: true, volume: 100 });
    longer(2);
    await m.play(boo, { group: 'g', fadeMs: 250 });
    ctx.currentTime = 11.998;
    await m.play(cheer, { group: 'g', fadeMs: 250 });
    assert.ok(near(marks(ctx.gains[1]!, 'ramp').at(-1)![1], 11.998 + EDGE), 'under EDGE_MS left: a ramp of EDGE_MS');
    assert.equal(ctx.sources[0]!.stops, 1);
    ctx.currentTime = 15;
    await m.play(boo, { group: 'g', fadeMs: 250 });
    assert.ok(near(marks(ctx.gains[2]!, 'ramp').at(-1)![1], 15 + EDGE), 'natural end past: a ramp of EDGE_MS, never zero or negative');
    assert.equal(ctx.sources[1]!.stops, 1);
  });

  it('23. a loop\'s fade-out is the full fade however long it has run, and a play with plenty left fades over the full fade', async () => {
    const m = make();
    await m.unlock();
    m.setBus('game', { on: true, volume: 100 });
    longer(2);
    const h = (await m.loop(slot('build', { loop: true })))!;
    ctx.currentTime = 50;
    h.stop(250);
    assert.deepEqual(marks(ctx.gains[1]!, 'ramp').at(-1), [0, 50.25]);
    ctx.currentTime = 60;
    await m.play(boo, { group: 'g', fadeMs: 250 });
    ctx.currentTime = 60.1;
    await m.play(cheer, { group: 'g', fadeMs: 250 });
    assert.ok(near(marks(ctx.gains[2]!, 'ramp').at(-1)![1], 60.35));
  });

  it('24. a replaced voice stops once and disconnects once whichever of its natural end or its fade-out comes first; a bus going off stops no play, only loops', async () => {
    const m = make();
    await m.unlock();
    m.setBus('game', { on: true, volume: 100 });
    longer(2);
    await m.play(boo, { group: 'g', fadeMs: 250 });
    ctx.currentTime = 11.9;
    await m.play(cheer, { group: 'g', fadeMs: 250 });
    const first = ctx.sources[0]!;
    first.onended?.();
    assert.deepEqual([first.stops, first.disconnects], [1, 1], 'replaced, then ended');
    const second = ctx.sources[1]!;
    second.onended?.();
    ctx.currentTime = 20;
    await m.play(boo, { group: 'g', fadeMs: 250 });
    assert.equal(second.stops, 0, 'a voice that ended before it was replaced is not stopped');
    m.setBus('game', { on: false, volume: 100 });
    assert.deepEqual(ctx.sources.map((s) => s.stops), [1, 0, 0]);
  });
  it('25. a loop\'s setGain(NaN) targets 0 and does not throw', async () => {
    const m = make();
    await m.unlock();
    m.setBus('game', { on: true, volume: 100 });
    const h = (await m.loop(slot('build', { loop: true })))!;
    assert.doesNotThrow(() => h.setGain(Number.NaN));
    assert.equal(ctx.gains[1]!.gain.targets.at(-1)![0], 0);
  });

  it('26. a loop\'s setGain(Infinity) and setGain of a non-number are not finite, so they read as 0 (Infinity does not clamp to 1), and do not throw', async () => {
    const m = make();
    await m.unlock();
    m.setBus('game', { on: true, volume: 100 });
    const h = (await m.loop(slot('build', { loop: true, gain: 2 })))!;
    for (const g of [Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, '0.5' as unknown as number, undefined as unknown as number]) {
      assert.doesNotThrow(() => h.setGain(g), String(g));
      assert.equal(ctx.gains[1]!.gain.targets.at(-1)![0], 0, `setGain(${String(g)})`);
    }
  });

  it('27. a bus volume that is not finite reads as 0, whether its node exists yet or not, and setBus does not throw', async () => {
    const m = make();
    await m.unlock();
    assert.doesNotThrow(() => m.setBus('game', { on: true, volume: Number.NaN }));
    await m.play(boo);
    const bus = ctx.gains[0]!;
    assert.equal(bus.gain.value, 0, 'the first busNode reads NaN as 0');
    m.setBus('game', { on: true, volume: 100 });
    for (const volume of [Number.NaN, Number.POSITIVE_INFINITY, undefined as unknown as number]) {
      assert.doesNotThrow(() => m.setBus('game', { on: true, volume }), String(volume));
      assert.equal(bus.gain.targets.at(-1)![0], 0, `volume ${String(volume)}`);
    }
  });

  const level = (g: FakeGain) => g.gain as EvalParam;
  const EPS = 1e-6;
  const make4 = async () => {
    const m = make();
    ctx.timeline = true;
    await m.unlock();
    m.setBus('game', { on: true, volume: 100 });
    longer(4);
    return m;
  };

  it('28. a voice replaced in the middle of its fade-in has no jump in the level heard, and reaches 0 by its fade-out\'s end', async () => {
    const m = await make4();
    await m.play(boo, { group: 'g', fadeMs: 2000 });
    const old = level(ctx.gains[1]!);
    ctx.currentTime = 10.5;
    const before = old.at(10.5 - EPS);
    assert.ok(near(before, 0.25, 1e-3), 'mid fade-in');
    await m.play(cheer, { group: 'g', fadeMs: 2000 });
    assert.ok(Math.abs(old.at(10.5 + EPS) - before) < 1e-3, `no jump: ${before} then ${old.at(10.5 + EPS)}`);
    assert.ok(near(old.at(12.5), 0) && near(old.at(13), 0), 'at 0 by the end of the fade-out');
  });

  it('29. a voice replaced in the middle of its tail has no jump in the level heard, and reaches 0 by its fade-out\'s end', async () => {
    const m = await make4();
    await m.play(boo, { group: 'g', fadeMs: 100, tailMs: 1000 });
    const old = level(ctx.gains[1]!);
    ctx.currentTime = 13.5;
    const before = old.at(13.5 - EPS);
    assert.ok(near(before, 0.5, 1e-3), 'mid tail');
    await m.play(cheer, { group: 'g', fadeMs: 100 });
    assert.ok(Math.abs(old.at(13.5 + EPS) - before) < 1e-3, `no jump: ${before} then ${old.at(13.5 + EPS)}`);
    assert.ok(near(old.at(13.6), 0) && near(old.at(14), 0), 'at 0 by the end of the fade-out');
  });

  it('30. a fresh play\'s level at its start time is 0, and it is at its level once the fade-in is done', async () => {
    const m = await make4();
    ctx.currentTime = 20;
    await m.play(boo, { tailMs: 500 });
    const v = level(ctx.gains[1]!);
    assert.equal(v.at(20), 0);
    assert.equal(v.value, 0, 'and so is the level read now');
    assert.ok(near(v.at(20 + EDGE), 1));
  });

  const flush = () => new Promise<void>((r) => setImmediate(r));

  it('31. warm before unlock fetches each src once and decodes nothing; unlock decodes each once, and a play then loads nothing more', async () => {
    const m = make();
    m.setBus('game', { on: true, volume: 100 });
    m.warm([boo, cheer]);
    await flush();
    assert.equal(fetchBytes.mock.callCount(), 2);
    assert.equal(ctx.decoded, 0);
    await m.unlock();
    await flush();
    assert.equal(ctx.decoded, 2);
    assert.deepEqual(await m.play(boo), { lengthMs: 1500 });
    assert.deepEqual(await m.play(cheer), { lengthMs: 1500 });
    assert.equal(fetchBytes.mock.callCount(), 2);
    assert.equal(ctx.decoded, 2);
  });

  it('32. warm after unlock fetches and decodes at once', async () => {
    const m = make();
    await m.unlock();
    m.setBus('game', { on: true, volume: 100 });
    m.warm([boo]);
    await flush();
    assert.equal(fetchBytes.mock.callCount(), 1);
    assert.equal(ctx.decoded, 1);
    assert.equal(ctx.sources.length, 0, 'warm sounds nothing');
  });

  it('33. warm on an off bus fetches nothing; setBus on fetches it; off and on again fetches nothing more', async () => {
    const m = make();
    m.warm([boo]);
    await flush();
    assert.equal(fetchBytes.mock.callCount(), 0);
    m.setBus('game', { on: true, volume: 100 });
    await flush();
    assert.equal(fetchBytes.mock.callCount(), 1);
    m.setBus('game', { on: false, volume: 100 });
    m.setBus('game', { on: true, volume: 100 });
    await flush();
    assert.equal(fetchBytes.mock.callCount(), 1);
  });

  it('34. two warms of one src, or a warm and a play together, fetch once and decode once', async () => {
    const m = make();
    m.setBus('game', { on: true, volume: 100 });
    m.warm([boo]);
    m.warm([boo]);
    await m.unlock();
    m.warm([boo]);
    const played = m.play(boo);
    m.warm([boo]);
    assert.deepEqual(await played, { lengthMs: 1500 });
    await flush();
    assert.equal(fetchBytes.mock.callCount(), 1);
    assert.equal(ctx.decoded, 1);
  });

  it('35. a failed fetch through warm is forgotten: the next play fetches again and sounds', async () => {
    const m = make();
    await m.unlock();
    m.setBus('game', { on: true, volume: 100 });
    fetchBytes.mock.mockImplementationOnce(async () => { throw new Error('404'); });
    m.warm([boo]);
    await flush();
    assert.equal(fetchBytes.mock.callCount(), 1);
    assert.deepEqual(await m.play(boo), { lengthMs: 1500 });
    assert.equal(fetchBytes.mock.callCount(), 2);
  });

  it('36. a failed decode deletes both entries for the src: the next play fetches again and decodes again', async () => {
    const m = make();
    await m.unlock();
    m.setBus('game', { on: true, volume: 100 });
    ctx.failDecode = true;
    m.warm([boo]);
    await flush();
    assert.equal(fetchBytes.mock.callCount(), 1);
    assert.equal(ctx.decoded, 1);
    ctx.failDecode = false;
    assert.deepEqual(await m.play(boo), { lengthMs: 1500 });
    assert.equal(fetchBytes.mock.callCount(), 2);
    assert.equal(ctx.decoded, 2);
  });

  it('37. warm makes no context', async () => {
    const m = make();
    m.setBus('game', { on: true, volume: 100 });
    m.warm([boo]);
    await flush();
    assert.equal(makeContext.mock.callCount(), 0);
  });

  describe('lateMs', () => {
    /** A mixer whose decode waits on a gate, with a voice already sounding in group g. */
    const gated = async () => {
      const m = make();
      await m.unlock();
      m.setBus('game', { on: true, volume: 100 });
      await m.play(boo, { group: 'g', fadeMs: 100 });
      let open: () => void = () => {};
      const gate = new Promise<void>((r) => { open = r; });
      ctx.decodeAudioData = (async () => { await gate; return { duration: 1.5 }; }) as never;
      return { m, open };
    };

    it('38. a play that resolves after lateMs is null, starts no source, and leaves its group voice sounding', async () => {
      const { m, open } = await gated();
      const voice = ctx.sources[0]!.to as FakeGain;
      const rampsBefore = voice.gain.ramps.length;
      const logBefore = voice.gain.log.length;
      const pending = m.play(cheer, { group: 'g', fadeMs: 100, lateMs: 100 });
      clock = 150;
      open();
      assert.equal(await pending, null);
      assert.equal(ctx.sources.length, 1, 'no second source');
      assert.equal(ctx.sources[0]!.stoppedAt, undefined, 'the group voice was not stopped');
      assert.equal(voice.gain.ramps.length, rampsBefore, 'no fade-out ramp');
      assert.equal(voice.gain.log.length, logBefore, 'nothing was scheduled on its gain');
    });

    it('39. a play that resolves within lateMs sounds', async () => {
      const { m, open } = await gated();
      const pending = m.play(cheer, { group: 'g', fadeMs: 100, lateMs: 100 });
      clock = 50;
      open();
      assert.deepEqual(await pending, { lengthMs: 1500 });
      assert.equal(ctx.sources.length, 2);
    });

    it('40. a play with no lateMs sounds however late it resolves', async () => {
      const { m, open } = await gated();
      const pending = m.play(cheer, { group: 'g', fadeMs: 100 });
      clock = 1_000_000;
      open();
      assert.deepEqual(await pending, { lengthMs: 1500 });
      assert.equal(ctx.sources.length, 2);
    });

    it('41. a lateMs that is not finite (NaN, Infinity, -Infinity) is ignored: the play sounds however late', async () => {
      for (const lateMs of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
        const { m, open } = await gated();
        const pending = m.play(cheer, { group: 'g', fadeMs: 100, lateMs });
        clock = 1_000_000;
        open();
        assert.deepEqual(await pending, { lengthMs: 1500 }, String(lateMs));
        assert.equal(ctx.sources.length, 2);
      }
    });

    it('42. lateMs 0 with the file already decoded and the clock unmoved sounds', async () => {
      const m = make();
      await m.unlock();
      m.setBus('game', { on: true, volume: 100 });
      await m.play(boo);
      assert.deepEqual(await m.play(boo, { lateMs: 0 }), { lengthMs: 1500 });
      assert.equal(ctx.sources.length, 2);
    });

    it('46. lateMs 0 or less drops a play that had to wait at all', async () => {
      for (const lateMs of [0, -1]) {
        const { m, open } = await gated();
        const pending = m.play(cheer, { group: 'g', fadeMs: 100, lateMs });
        clock += 1;
        open();
        assert.equal(await pending, null, String(lateMs));
        assert.equal(ctx.sources.length, 1, 'no second source');
      }
    });
  });

  describe('warm, keys and bytes', () => {
    /** A fetch that waits on a gate, then hands a fresh ArrayBuffer. */
    const gatedFetch = () => {
      let open: () => void = () => {};
      const gate = new Promise<void>((r) => { open = r; });
      fetchBytes.mock.mockImplementation(async () => { await gate; return new ArrayBuffer(8); });
      return open;
    };

    it('43. two slots sharing a src on different buses are both remembered: turning the first bus on fetches the file', async () => {
      const m = make();
      m.setBus('game', { on: false, volume: 100 });
      m.setBus('interface', { on: false, volume: 100 });
      m.warm([slot('x', { bus: 'game' })]);
      m.warm([slot('x', { bus: 'interface' })]);
      m.setBus('game', { on: true, volume: 100 });
      await flush();
      assert.equal(fetchBytes.mock.callCount(), 1, 'x is fetched when the game bus is turned on');
    });

    it('44. a fetch still in flight when unlock runs: the warmed src is decoded exactly once after the fetch lands', async () => {
      const m = make();
      m.setBus('game', { on: true, volume: 100 });
      const open = gatedFetch();
      m.warm([boo]);
      await m.unlock();
      open();
      await flush();
      assert.equal(fetchBytes.mock.callCount(), 1);
      assert.equal(ctx.decoded, 1);
      assert.deepEqual(await m.play(boo), { lengthMs: 1500 });
      assert.equal(ctx.decoded, 1);
    });

    it('45. a bus turned off and on while a warm\'s fetch is in flight fetches once in all', async () => {
      const m = make();
      m.setBus('game', { on: true, volume: 100 });
      const open = gatedFetch();
      m.warm([boo]);
      m.setBus('game', { on: false, volume: 100 });
      m.setBus('game', { on: true, volume: 100 });
      open();
      await flush();
      assert.equal(fetchBytes.mock.callCount(), 1);
      await m.unlock();
      await flush();
      assert.equal(fetchBytes.mock.callCount(), 1);
      assert.equal(ctx.decoded, 1);
    });
  });
  describe('voices and the limiter', () => {
    /** An unlocked mixer with the game bus on; `play` of one slot in group g with the given options, n times. */
    const unlocked = async () => {
      const m = make();
      await m.unlock();
      m.setBus('game', { on: true, volume: 100 });
      return m;
    };
    const stoppedAts = () => ctx.sources.map((s) => s.stoppedAt);

    it('47. with voices 3, three plays in a group start three sources and stop none', async () => {
      const m = await unlocked();
      for (let i = 0; i < 3; i++) await m.play(boo, { group: 'g', fadeMs: 100, voices: 3 });
      assert.equal(ctx.sources.length, 3);
      assert.deepEqual(stoppedAts(), [undefined, undefined, undefined]);
    });

    it('48. with voices 3, a fourth play stops the first source only, over max(fadeMs, EDGE_MS)', async () => {
      const m = await unlocked();
      for (let i = 0; i < 3; i++) await m.play(boo, { group: 'g', fadeMs: 100, voices: 3 });
      await m.play(cheer, { group: 'g', fadeMs: 100, voices: 3 });
      assert.equal(ctx.sources.length, 4);
      assert.ok(Math.abs(ctx.sources[0]!.stoppedAt! - (10 + Math.max(100, EDGE_MS) / 1000)) < 1e-9, 'the oldest fades out over the fade');
      assert.deepEqual(stoppedAts().slice(1), [undefined, undefined, undefined], 'the second, third and fourth are not stopped');
    });

    it('49. with voices 3, a voice that ended by itself leaves the pool, so a fourth play stops nothing', async () => {
      const m = await unlocked();
      for (let i = 0; i < 3; i++) await m.play(boo, { group: 'g', fadeMs: 100, voices: 3 });
      ctx.sources[0]!.onended?.();
      await m.play(cheer, { group: 'g', fadeMs: 100, voices: 3 });
      assert.equal(ctx.sources.length, 4);
      assert.deepEqual(stoppedAts(), [undefined, undefined, undefined, undefined]);
    });

    it('50. a voices that is NaN, 0, -1 or Infinity is read as 1, and 2.7 as 2', async () => {
      for (const voices of [Number.NaN, 0, -1, Number.POSITIVE_INFINITY]) {
        const m = await unlocked();
        await m.play(boo, { group: 'g', fadeMs: 100, voices });
        await m.play(cheer, { group: 'g', fadeMs: 100, voices });
        assert.ok(ctx.sources[0]!.stoppedAt !== undefined, `voices ${voices}: the second play stops the first`);
      }
      const m = await unlocked();
      await m.play(boo, { group: 'g', fadeMs: 100, voices: 2.7 });
      await m.play(boo, { group: 'g', fadeMs: 100, voices: 2.7 });
      assert.deepEqual(stoppedAts(), [undefined, undefined], 'two fit under 2.7');
      await m.play(cheer, { group: 'g', fadeMs: 100, voices: 2.7 });
      assert.ok(ctx.sources[0]!.stoppedAt !== undefined, 'the third stops the first');
      assert.equal(ctx.sources[1]!.stoppedAt, undefined);
    });

    it('51. the cap is the newest play\'s: a play with voices 1 after three with voices 3 stops all three', async () => {
      const m = await unlocked();
      for (let i = 0; i < 3; i++) await m.play(boo, { group: 'g', fadeMs: 100, voices: 3 });
      await m.play(cheer, { group: 'g', fadeMs: 100, voices: 1 });
      assert.ok(ctx.sources.slice(0, 3).every((s) => s.stoppedAt !== undefined), 'all three stopped');
      assert.equal(ctx.sources[3]!.stoppedAt, undefined);
    });

    it('52. a late play into a full pool stops nothing', async () => {
      const m = await unlocked();
      await m.play(boo, { group: 'g', fadeMs: 100, voices: 2 });
      await m.play(boo, { group: 'g', fadeMs: 100, voices: 2 });
      let open: () => void = () => {};
      const gate = new Promise<void>((r) => { open = r; });
      ctx.decodeAudioData = (async () => { await gate; return { duration: 1.5 }; }) as never;
      const pending = m.play(cheer, { group: 'g', fadeMs: 100, voices: 2, lateMs: 0 });
      clock = 50;
      open();
      assert.equal(await pending, null);
      assert.equal(ctx.sources.length, 2);
      assert.deepEqual(stoppedAts(), [undefined, undefined]);
    });

    it('53. a loop in a group stops every voice in it; it counts as a voice to later plays, and the cap stops it as a replaced loop', async () => {
      const m = await unlocked();
      await m.play(boo, { group: 'g', fadeMs: 100, voices: 2 });
      await m.play(boo, { group: 'g', fadeMs: 100, voices: 2 });
      const onStop = mock.fn();
      await m.loop(slot('build', { loop: true }), { group: 'g', onStop });
      assert.ok(ctx.sources[0]!.stoppedAt !== undefined && ctx.sources[1]!.stoppedAt !== undefined, 'the loop stopped both plays');
      const loopSource = ctx.sources[2]!;
      await m.play(cheer, { group: 'g', fadeMs: 100, voices: 2 });
      assert.equal(loopSource.stoppedAt, undefined, 'a play with room leaves the loop sounding');
      assert.equal(onStop.mock.callCount(), 0);
      await m.play(cheer, { group: 'g', fadeMs: 100, voices: 2 });
      assert.ok(loopSource.stoppedAt !== undefined, 'the third voice stops the loop');
      assert.deepEqual(onStop.mock.calls.map((c) => c.arguments), [['replaced']]);
    });

    it('57. a smaller cap past a loop ends each voice once, and the pool holds only the new voice', async () => {
      const m = await unlocked();
      await m.loop(slot('build', { loop: true }), { group: 'g' });
      await m.play(boo, { group: 'g', fadeMs: 100, voices: 3 });
      await m.play(boo, { group: 'g', fadeMs: 100, voices: 3 });
      await m.play(cheer, { group: 'g', fadeMs: 100, voices: 1 });
      assert.deepEqual(ctx.sources.map((s) => s.stops), [1, 1, 1, 0], 'the loop and both plays end once');
      await m.play(cheer, { group: 'g', fadeMs: 100, voices: 3 });
      assert.deepEqual(ctx.sources.map((s) => s.stops), [1, 1, 1, 0, 0], 'the pool held one voice, so a cap of 3 ends nothing again');
    });

    it('58. a voice whose wrapped onended throws still leaves the pool', async () => {
      const m = await unlocked();
      await m.play(boo, { group: 'g', fadeMs: 100, voices: 2 });
      const first = ctx.sources[0]!;
      first.disconnect = () => { throw new Error('gone'); };
      assert.throws(() => first.onended?.());
      await m.play(boo, { group: 'g', fadeMs: 100, voices: 2 });
      await m.play(boo, { group: 'g', fadeMs: 100, voices: 2 });
      assert.deepEqual(ctx.sources.map((s) => s.stops), [0, 0, 0], 'the ended voice no longer counts toward the cap');
    });

    it('54. on the first play one compressor is made with the limiter values, connected to the destination, and the bus gain to it; a second bus makes no second', async () => {
      const m = await unlocked();
      m.setBus('interface', { on: true, volume: 100 });
      await m.play(boo);
      assert.equal(ctx.compressors.length, 1);
      const comp = ctx.compressors[0]!;
      const values = { threshold: comp.threshold.value, knee: comp.knee.value, ratio: comp.ratio.value, attack: comp.attack.value, release: comp.release.value };
      assert.deepEqual(values, { threshold: -1, knee: 0, ratio: 20, attack: 0.002, release: 0.1 });
      assert.deepEqual(values, mixerModule.LIMITER, 'the exported LIMITER is those values');
      assert.equal(comp.to, ctx.destination);
      assert.equal(ctx.gains[0]!.to, comp, 'the game bus gain feeds the compressor');
      await m.play(slot('click', { bus: 'interface' }));
      assert.equal(ctx.compressors.length, 1, 'no second compressor');
      assert.equal(ctx.gains.find((g) => g !== ctx.gains[0] && g.to === comp) !== undefined, true, 'the interface bus feeds the same compressor');
    });

    for (const [name, arrange] of [
      ['55. a context with no createDynamicsCompressor', () => { delete ctx.createDynamicsCompressor; }],
      ['56. a createDynamicsCompressor that throws', () => { ctx.throwCompressor = true; }],
    ] as const) {
      it(`${name} connects the bus gain to the destination, and the play resolves`, async () => {
        const m = make();
        arrange();
        await m.unlock();
        m.setBus('game', { on: true, volume: 100 });
        assert.deepEqual(await m.play(boo), { lengthMs: 1500 });
        assert.equal(ctx.gains[0]!.to, ctx.destination);
        assert.equal(ctx.compressors.length, 0);
      });
    }
  });

  describe('a sound the instance generates (`SoundSlot.bytes`)', () => {
    const noise = (key: string, made: () => ArrayBuffer, extra: Partial<SoundSlot> = {}): SoundSlot => ({ key, src: `generated:${key}`, bus: 'game', caption: key, captionKind: 'important', loop: true, bytes: made, ...extra });

    it('57. a loop is made from the slot\'s own bytes, nothing is fetched, and the bytes are made once for as many loops and plays as ask', async () => {
      const m = make();
      await m.unlock();
      m.setBus('game', { on: true, volume: 100 });
      const made = mock.fn(() => new ArrayBuffer(16));
      const hiss = noise('hiss', made);
      const h = await m.loop(hiss);
      assert.notEqual(h, null);
      assert.equal(ctx.sources.at(-1)?.loop, true);
      assert.equal(fetchBytes.mock.callCount(), 0, 'a generated sound is never fetched');
      assert.equal(made.mock.callCount(), 1);
      assert.notEqual(await m.loop(hiss), null);
      assert.deepEqual(await m.play(hiss), { lengthMs: 1500 });
      assert.equal(made.mock.callCount(), 1, 'decoded once a page, as a file is');
      assert.equal(ctx.decoded, 1);
    });

    it('58. warmed, the bytes are made at once and nothing is fetched; a bus that is off makes nothing', async () => {
      const m = make();
      const made = mock.fn(() => new ArrayBuffer(16));
      const hiss = noise('hiss', made);
      m.warm([hiss]);
      assert.equal(made.mock.callCount(), 0, 'a bus that is off makes nothing');
      m.setBus('game', { on: true, volume: 100 });
      await Promise.resolve();
      assert.equal(made.mock.callCount(), 1);
      assert.equal(fetchBytes.mock.callCount(), 0);
    });

    it('59. a generator that throws is a sound that fails: null for that play, tried again on the next, and the mixer never throws', async () => {
      const m = make();
      await m.unlock();
      m.setBus('game', { on: true, volume: 100 });
      let broken = true;
      const sick = noise('sick', () => { if (broken) throw new Error('no noise today'); return new ArrayBuffer(16); });
      assert.equal(await m.loop(sick), null);
      broken = false;
      assert.notEqual(await m.loop(sick), null);
    });
  });
  describe('a media element (`Mixer.element`)', () => {
    const video = () => ({ muted: true });
    const lastRamp = (g: FakeGain) => g.gain.ramps.at(-1);

    it('60. before the unlock it stays muted and makes no source; at the unlock it gets one, is unmuted after connecting, and ramps from 0 to the last setGain', async () => {
      const m = make();
      const el = video();
      const h = m.element(el, 'game', { gain: 0.5 });
      h.setGain(0.4);
      h.setGain(0.8);
      assert.equal(el.muted, true);
      await m.unlock();
      assert.equal(ctx.mediaSources.length, 1);
      assert.equal(ctx.mediaSources[0]!.mutedAtConnect, true, 'unmuted only after it was connected');
      assert.equal(el.muted, false);
      const voice = ctx.gains.find((g) => g === ctx.mediaSources[0]!.to)!;
      assert.ok(voice, 'the source goes through a gain of its own');
      assert.ok(voice.gain.log[0]!.startsWith('set 0 '), `starts at 0, got ${voice.gain.log[0]}`);
      const [v, t] = lastRamp(voice)!;
      assert.ok(Math.abs(v - 0.4) < 1e-9, `ramps to the last setGain times the slot gain, got ${v}`);
      assert.ok(t - ctx.now >= EDGE_MS / 1000 - 1e-9, 'over at least EDGE_MS');
      assert.equal(voice.to, ctx.gains.find((g) => g !== voice && g.to === ctx.compressors[0]), 'into the bus node');
    });

    it('61. an element given before the unlock makes no source until then', async () => {
      const m = make();
      m.element(video(), 'game');
      assert.equal(makeContext.mock.callCount(), 0);
      await m.unlock();
      assert.equal(ctx.mediaSources.length, 1);
    });

    it('62. a second element() of the same element makes no second source; stopping the first, even with its timer still to fire, leaves the second sounding', async (t) => {
      t.mock.timers.enable({ apis: ['setTimeout'] });
      const m = make();
      await m.unlock();
      const el = video();
      const a = m.element(el, 'game');
      a.setGain(1);
      assert.equal(ctx.mediaSources.length, 1);
      a.stop(100);
      const b = m.element(el, 'game');
      b.setGain(1);
      assert.equal(ctx.mediaSources.length, 1);
      t.mock.timers.tick(Math.max(100, EDGE_MS) + 1);
      assert.equal(el.muted, false, 'the first handle`s late mute is not the second`s');
      assert.notEqual(ctx.mediaSources[0]!.to, undefined);
    });

    it('62b. a stopped element with no successor is muted once the timer fires', async (t) => {
      t.mock.timers.enable({ apis: ['setTimeout'] });
      const m = make();
      await m.unlock();
      const el = video();
      m.element(el, 'game').stop(50);
      assert.equal(el.muted, false);
      t.mock.timers.tick(50);
      assert.equal(el.muted, true);
    });

    it('62c. a stopped voice is disconnected from its bus once its fade is down, and not before', async (t) => {
      t.mock.timers.enable({ apis: ['setTimeout'] });
      const m = make();
      await m.unlock();
      m.element(video(), 'game').stop(100);
      const voice = ctx.gains.find((g) => g === ctx.mediaSources[0]!.to)!;
      t.mock.timers.tick(99);
      assert.equal(voice.disconnected, false, 'still fading');
      t.mock.timers.tick(1);
      assert.equal(voice.disconnected, true);
      assert.equal(ctx.mediaSources[0]!.targets.has(voice), false, 'the source no longer feeds it');
    });

    it('62d. a second element() fades the superseded voice out over EDGE_MS and then disconnects it; the source feeds only the new one, and the cut is never abrupt', async (t) => {
      t.mock.timers.enable({ apis: ['setTimeout'] });
      const m = make();
      await m.unlock();
      const el = video();
      m.element(el, 'game').setGain(1);
      const old = ctx.gains.find((g) => g === ctx.mediaSources[0]!.to)!;
      m.element(el, 'game').setGain(1);
      const live = ctx.gains.find((g) => g === ctx.mediaSources[0]!.to)!;
      assert.notEqual(live, old);
      assert.equal(old.disconnected, false, 'not cut at once');
      const [v, at] = lastRamp(old)!;
      assert.equal(v, 0);
      assert.ok(Math.abs(at - (ctx.now + EDGE_MS / 1000)) < 1e-9, 'faded over EDGE_MS');
      t.mock.timers.tick(EDGE_MS);
      assert.equal(old.disconnected, true);
      assert.deepEqual([...ctx.mediaSources[0]!.targets], [live]);
      assert.equal(live.disconnected, false);
    });

    it('62e. N elements and N re-elements leave only the live voices connected', async (t) => {
      t.mock.timers.enable({ apis: ['setTimeout'] });
      const m = make();
      await m.unlock();
      const els = [video(), video(), video()];
      for (const el of els) { m.element(el, 'game').stop(0); m.element(el, 'game').setGain(1); m.element(el, 'game').setGain(1); }
      t.mock.timers.tick(1000);
      const live = new Set(ctx.mediaSources.map((s) => s.to));
      assert.equal(live.size, 3);
      const voices = ctx.gains.filter((g) => g.to !== ctx.compressors[0]);
      assert.equal(voices.length, 9);
      for (const g of voices) assert.equal(g.disconnected, !live.has(g), 'only a live voice stays connected');
    });

    it('62f. a superseded handle`s setGain is ignored: inside the supersede window the old voice keeps ramping to 0', async (t) => {
      t.mock.timers.enable({ apis: ['setTimeout'] });
      const m = make();
      await m.unlock();
      const el = video();
      const h1 = m.element(el, 'game');
      h1.setGain(1);
      const old = ctx.gains.find((g) => g === ctx.mediaSources[0]!.to)!;
      const h2 = m.element(el, 'game');
      h2.setGain(1);
      const before = [...old.gain.log];
      const targets = old.gain.targets.length;
      h1.setGain(1);
      assert.deepEqual(old.gain.log, before, 'the old voice`s gain was not touched');
      assert.equal(old.gain.targets.length, targets, 'no new target set on the old voice');
      assert.equal(lastRamp(old)![0], 0);
      t.mock.timers.tick(EDGE_MS);
      assert.equal(old.disconnected, true);
    });

    it('62g. a superseded handle`s stop does not re-ramp the old voice over its own fadeMs, and does not mute the element the new handle owns', async (t) => {
      t.mock.timers.enable({ apis: ['setTimeout'] });
      const m = make();
      await m.unlock();
      const el = video();
      const h1 = m.element(el, 'game');
      h1.setGain(1);
      const old = ctx.gains.find((g) => g === ctx.mediaSources[0]!.to)!;
      const h2 = m.element(el, 'game');
      h2.setGain(1);
      const before = [...old.gain.log];
      h1.stop(EDGE_MS * 10);
      assert.deepEqual(old.gain.log, before, 'the old voice is already fading and is not re-ramped');
      t.mock.timers.tick(EDGE_MS * 10 + 1);
      assert.equal(old.disconnected, true);
      assert.equal(el.muted, false, 'the new handle owns the element');
      const live = ctx.gains.find((g) => g === ctx.mediaSources[0]!.to)!;
      assert.equal(live.disconnected, false);
    });

    it('63. a bus turned off takes the bus level to 0, keeps the element unmuted and attached, and fires no stop', async () => {
      const m = make();
      await m.unlock();
      m.setBus('game', { on: true, volume: 100 });
      const el = video();
      const h = m.element(el, 'game');
      h.setGain(1);
      const bus = ctx.gains.find((g) => g.to === ctx.compressors[0])!;
      assert.equal(bus.gain.value, 1);
      m.setBus('game', { on: false, volume: 100 });
      assert.equal(bus.gain.targets.at(-1)![0], 0);
      assert.equal(el.muted, false);
      assert.notEqual(ctx.mediaSources[0]!.to, undefined);
      const voice = ctx.gains.find((g) => g === ctx.mediaSources[0]!.to)!;
      assert.equal(voice.disconnected, false);
      assert.ok(!voice.gain.ramps.some(([v]) => v === 0 && voice.gain.ramps.length > 1), 'its own gain is not ramped down');
    });

    it('64. stop ramps its gain to 0 over at least EDGE_MS and mutes the element once the ramp is done', async (t) => {
      t.mock.timers.enable({ apis: ['setTimeout'] });
      const m = make();
      await m.unlock();
      const el = video();
      const h = m.element(el, 'game');
      h.setGain(1);
      h.stop(100);
      const voice = ctx.gains.find((g) => g === ctx.mediaSources[0]!.to)!;
      const [v, at] = lastRamp(voice)!;
      assert.equal(v, 0);
      assert.ok(Math.abs(at - (ctx.now + 0.1)) < 1e-9);
      assert.equal(el.muted, false, 'not muted until the fade is down');
      t.mock.timers.tick(100);
      assert.equal(el.muted, true);
      h.setGain(1);
      assert.equal(voice.gain.targets.length <= 1, true, 'a stopped handle takes no more gain');
    });

    it('65. a stop of 0 still ramps over EDGE_MS', async (t) => {
      t.mock.timers.enable({ apis: ['setTimeout'] });
      const m = make();
      await m.unlock();
      const h = m.element(video(), 'game');
      h.stop(0);
      const voice = ctx.gains.find((g) => g === ctx.mediaSources[0]!.to)!;
      const [, at] = lastRamp(voice)!;
      assert.ok(Math.abs(at - (ctx.now + EDGE_MS / 1000)) < 1e-9);
    });

    it('66. a stop before the unlock means it never attaches', async (t) => {
      t.mock.timers.enable({ apis: ['setTimeout'] });
      const m = make();
      const el = video();
      m.element(el, 'game').stop(0);
      await m.unlock();
      t.mock.timers.tick(1000);
      assert.equal(ctx.mediaSources.length, 0);
      assert.equal(el.muted, true);
    });

    it('67. a context with no createMediaElementSource leaves the element muted, and never throws into the caller', async () => {
      const m = make();
      await m.unlock();
      delete ctx.createMediaElementSource;
      const el = video();
      const h = m.element(el, 'game');
      assert.doesNotThrow(() => { h.setGain(1); h.stop(0); });
      assert.equal(el.muted, true);
    });

    it('68. a context whose createMediaElementSource throws leaves the element muted, inert and never throws', async () => {
      const m = make();
      await m.unlock();
      ctx.throwMedia = true;
      const el = video();
      const h = m.element(el, 'game');
      assert.doesNotThrow(() => { h.setGain(1); h.stop(0); });
      assert.equal(el.muted, true);
      const before = m.element(video(), 'game');
      assert.doesNotThrow(() => before.setGain(1));
    });

    it('69. an element given before the unlock on such a context is left muted too', async () => {
      const m = make();
      const el = video();
      const h = m.element(el, 'game');
      h.setGain(1);
      makeContext.mock.mockImplementationOnce(() => { const c = new FakeContext(); delete c.createMediaElementSource; ctx = c; return c; });
      await m.unlock();
      assert.equal(el.muted, true);
    });

    it('70. a NaN or infinite setGain is read as 0, and a slot gain that is not a finite number above 0 is 1', async () => {
      const m = make();
      await m.unlock();
      const h = m.element(video(), 'game', { gain: -3 });
      const voice = ctx.gains.find((g) => g === ctx.mediaSources[0]!.to)!;
      assert.doesNotThrow(() => h.setGain(Number.NaN));
      assert.equal(voice.gain.targets.at(-1)![0], 0);
      h.setGain(0.5);
      assert.equal(voice.gain.targets.at(-1)![0], 0.5);
      assert.doesNotThrow(() => h.setGain(Number.POSITIVE_INFINITY));
      assert.equal(voice.gain.targets.at(-1)![0], 0, 'Infinity is not finite, so it reads 0');
      const h2 = m.element(video(), 'game', { gain: Number.POSITIVE_INFINITY });
      const voice2 = ctx.gains.find((g) => g === ctx.mediaSources[1]!.to)!;
      h2.setGain(1);
      assert.equal(voice2.gain.targets.at(-1)![0], 1, 'an Infinity slot gain reads 1');
    });
  });

  describe('a loop\'s controls and resonance', () => {
    const RES = { baseHz: 260, decayS: 0.9, damping: 0.6, aspect: 0.62, wet: 0.3 } as const;
    const tone = (extra: Partial<SoundSlot> = {}) => slot('tone', { loop: true, tone: true, ...extra });
    const ring = (extra: Partial<SoundSlot> = {}) => slot('ring', { loop: true, resonance: RES, ...extra });
    async function ready() {
      const m = make();
      await m.unlock();
      m.setBus('game', { on: true, volume: 100 });
      return m;
    }

    it('71. a tone loop runs source, filter, voice, and setTone targets the filter\'s frequency; a loop without tone makes no filter', async () => {
      const m = await ready();
      const h = (await m.loop(tone()))!;
      const f = ctx.filters[0]!;
      assert.equal(ctx.filters.length, 1);
      assert.equal(ctx.sources[0]!.to, f, 'the source feeds the filter');
      assert.equal(f.to, ctx.gains[1], 'the filter feeds the voice');
      assert.equal(f.type, 'lowpass');
      assert.equal(f.frequency.value, 20000);
      assert.equal(f.Q.value, 0);
      h.setTone(2000);
      assert.deepEqual(f.frequency.targets.at(-1), [2000, 10, 0.05]);
      await m.loop(slot('plain', { loop: true }));
      assert.equal(ctx.filters.length, 1, 'a loop with no tone makes no filter');
    });

    it('72. setTone clamps to 20..20000 and ignores NaN, 0, a negative and a call after stop', async () => {
      const m = await ready();
      const h = (await m.loop(tone()))!;
      const f = ctx.filters[0]!;
      h.setTone(50000);
      assert.equal(f.frequency.targets.at(-1)![0], 20000);
      h.setTone(5);
      assert.equal(f.frequency.targets.at(-1)![0], 20);
      const n = f.frequency.targets.length;
      for (const hz of [Number.NaN, 0, -5]) h.setTone(hz);
      assert.equal(f.frequency.targets.length, n, 'NaN, 0 and -5 change nothing');
      h.stop(0);
      h.setTone(1000);
      assert.equal(f.frequency.targets.length, n, 'a stopped loop changes nothing');
      const plain = (await m.loop(slot('plain', { loop: true })))!;
      assert.doesNotThrow(() => plain.setTone(1000));
      assert.equal(ctx.filters.length, 1);
    });

    it('73. setRate targets playbackRate with a 30 ms constant, and ignores NaN, 0, Infinity, a stopped loop and a source with no rate', async () => {
      const m = await ready();
      const h = (await m.loop(slot('r', { loop: true })))!;
      const rate = ctx.sources[0]!.playbackRate!;
      h.setRate(1.2);
      assert.deepEqual(rate.targets.at(-1), [1.2, 10, 0.03]);
      const n = rate.targets.length;
      for (const r of [Number.NaN, 0, -1, Number.POSITIVE_INFINITY]) h.setRate(r);
      assert.equal(rate.targets.length, n, 'NaN, 0, -1 and Infinity change nothing');
      h.stop(0);
      h.setRate(2);
      assert.equal(rate.targets.length, n, 'a stopped loop changes nothing');
      const make1 = ctx.createBufferSource.bind(ctx);
      ctx.createBufferSource = () => { const s = make1(); delete s.playbackRate; return s; };
      const bare = (await m.loop(slot('r2', { loop: true })))!;
      assert.doesNotThrow(() => bare.setRate(1.5));
    });

    it('74. glideMs sets the time constant of setGain (20 gives 0.02), and the default stays 0.05', async () => {
      const m = await ready();
      const quick = (await m.loop(slot('q', { loop: true, glideMs: 20 })))!;
      quick.setGain(0.5);
      assert.equal(ctx.gains[1]!.gain.targets.at(-1)![2], 0.02);
      const normal = (await m.loop(slot('n', { loop: true })))!;
      normal.setGain(0.5);
      assert.equal(ctx.gains[2]!.gain.targets.at(-1)![2], 0.05);
      const toned = (await m.loop(tone({ glideMs: 20 })))!;
      toned.setTone(1000);
      assert.equal(ctx.filters[0]!.frequency.targets.at(-1)![2], 0.02, 'the tone glides by the same constant');
    });

    it('75. a resonance loop sends its voice through one convolver and a wet gain into the bus; the convolver holds round(rate x decayS x 1.5) frames; two loops share one impulse', async () => {
      const m = await ready();
      await m.loop(ring());
      const bus = ctx.gains[0]!;
      const voice = ctx.gains[1]!;
      const wet = ctx.gains[2]!;
      const conv = ctx.convolvers[0]!;
      assert.equal(ctx.convolvers.length, 1);
      assert.ok(voice.tos.includes(bus), 'the voice stays dry into the bus');
      assert.ok(voice.tos.includes(conv), 'the voice feeds the convolver');
      assert.equal(conv.to, wet, 'the convolver feeds the wet gain');
      assert.equal(wet.to, bus, 'the wet gain feeds the bus');
      assert.equal(wet.gain.value, 0.3);
      assert.equal(conv.normalize, true, 'normalized, as the owner heard it at wet 0.3');
      const b = conv.buffer as { channels: number; length: number; rate: number };
      assert.equal(b.length, Math.round(48000 * 0.9 * 1.5));
      assert.equal(b.channels, 2);
      assert.equal(b.rate, 48000);
      await m.loop(ring());
      assert.equal(ctx.madeBuffers.length, 1, 'one impulse for the slot');
      assert.equal(ctx.convolvers[1]!.buffer, b, 'both convolvers hold it');
    });

    it('76. warming a resonance slot with a context builds the impulse before any loop; with no context it builds nothing', async () => {
      const m = make();
      m.setBus('game', { on: true, volume: 100 });
      m.warm([ring()]);
      assert.equal(ctx.madeBuffers.length, 0, 'no context yet, nothing built');
      await m.unlock();
      assert.equal(ctx.madeBuffers.length, 1, 'the unlock pass builds it');
      const m2 = await ready();
      m2.warm([ring({ key: 'ring2', src: '/ring2.mp3' })]);
      assert.equal(ctx.madeBuffers.length, 1, 'a slot warmed with a context builds it at once');
      await m2.loop(ring({ key: 'ring2', src: '/ring2.mp3' }));
      assert.equal(ctx.madeBuffers.length, 1, 'the loop uses the warmed one');
    });

    it('77. after stop(120) the convolver and wet gain stay connected until 120 + decayS x 1500 ms, then are disconnected', async () => {
      mock.timers.enable({ apis: ['setTimeout'] });
      try {
        const m = await ready();
        const h = (await m.loop(ring()))!;
        const wet = ctx.gains[2]!;
        const conv = ctx.convolvers[0]!;
        h.stop(120);
        const at = 120 + 0.9 * 1500;
        mock.timers.tick(at - 1);
        assert.equal(conv.disconnected, false);
        assert.equal(wet.disconnected, false);
        mock.timers.tick(1);
        assert.equal(conv.disconnected, true);
        assert.equal(wet.disconnected, true);
      } finally { mock.timers.reset(); }
    });

    it('78. the source ending cuts the source and the dry path but leaves the voice feeding the convolver until the tail is over', async () => {
      const m = await ready();
      await m.loop(ring());
      const bus = ctx.gains[0]!;
      const voice = ctx.gains[1]!;
      ctx.sources[0]!.onended!();
      assert.equal(ctx.sources[0]!.disconnects, 1);
      assert.deepEqual(voice.droppedTos, [bus], 'the voice leaves the bus alone');
      assert.equal(voice.disconnected, false, 'and still feeds the convolver');
    });

    it('79. a context with no createConvolver, createBiquadFilter or createBuffer plays tone and resonance slots as a plain loop, and its setTone changes nothing', async () => {
      mock.timers.enable({ apis: ['setTimeout'] });
      try {
      for (const gone of ['createConvolver', 'createBiquadFilter', 'createBuffer'] as const) {
        const m = make();
        makeContext.mock.mockImplementationOnce(() => { const c = new FakeContext(); delete c[gone]; ctx = c; return c; });
        await m.unlock();
        m.setBus('game', { on: true, volume: 100 });
        const h = await m.loop(slot('both', { loop: true, tone: true, resonance: RES }));
        assert.notEqual(h, null, gone);
        assert.doesNotThrow(() => { h!.setTone(1000); h!.setGain(1); h!.stop(0); }, gone);
        if (gone === 'createBiquadFilter') {
          assert.equal(ctx.sources[0]!.to, ctx.gains[1], 'the source feeds the voice');
          assert.equal(ctx.convolvers.length, 1, 'the ring still sounds');
        } else {
          assert.equal(ctx.filters.length, 1, 'the filter still sounds');
          assert.equal(ctx.convolvers.length, 0, `${gone}: no ring`);
        }
      }
      } finally { mock.timers.reset(); }
    });

    it('83. a ring whose wet gain cannot connect leaves the loop dry and nothing connected to the convolver', async () => {
      const m = await ready();
      const make1 = ctx.createGain.bind(ctx);
      let made = 0;
      ctx.createGain = () => {
        const g = make1();
        if (++made === 3) g.connect = () => { throw new Error('InvalidAccessError'); };
        return g;
      };
      const h = await m.loop(ring());
      assert.notEqual(h, null, 'the loop still plays');
      const conv = ctx.convolvers[0]!;
      const voice = ctx.gains[1]!;
      const wet = ctx.gains[2]!;
      assert.equal(conv.disconnected, true, 'the convolver is cut');
      assert.equal(wet.disconnected, true, 'the wet gain is cut');
      assert.ok(voice.droppedTos.includes(conv), 'the voice no longer feeds the convolver');
      assert.ok(voice.tos.includes(ctx.gains[0]!), 'the voice stays dry into the bus');
    });

    it('84. stop(0) on a ring disconnects it after EDGE_MS + decayS x 1500 ms, not before', async () => {
      mock.timers.enable({ apis: ['setTimeout'] });
      try {
        const m = await ready();
        const h = (await m.loop(ring()))!;
        h.stop(0);
        const at = EDGE_MS + 0.9 * 1500;
        mock.timers.tick(at - 1);
        assert.equal(ctx.convolvers[0]!.disconnected, false);
        mock.timers.tick(1);
        assert.equal(ctx.convolvers[0]!.disconnected, true);
        assert.equal(ctx.gains[2]!.disconnected, true);
      } finally { mock.timers.reset(); }
    });

    it('85. a ring loop replaced in its group still rings out, and its ring disconnects after the tail', async () => {
      mock.timers.enable({ apis: ['setTimeout'] });
      try {
        const m = await ready();
        await m.loop(ring(), { group: 'g' } as never);
        await m.loop(ring({ key: 'ring-b', src: '/ring-b.mp3' }), { group: 'g' } as never);
        const old = ctx.convolvers[0]!;
        assert.equal(old.disconnected, false, 'not cut at once');
        mock.timers.tick(EDGE_MS + 0.9 * 1500 - 1);
        assert.equal(old.disconnected, false);
        mock.timers.tick(1);
        assert.equal(old.disconnected, true);
        assert.equal(ctx.convolvers[1]!.disconnected, false, 'the new loop\'s ring is untouched');
      } finally { mock.timers.reset(); }
    });

    it('86. two resonances on one src build two impulses; a different wet alone shares one', async () => {
      const m = await ready();
      await m.loop(ring());
      await m.loop(ring({ resonance: { ...RES, wet: 0.5 } }));
      assert.equal(ctx.madeBuffers.length, 1, 'wet does not shape the impulse');
      await m.loop(ring({ resonance: { ...RES, decayS: 0.5 } }));
      assert.equal(ctx.madeBuffers.length, 2);
      assert.equal(ctx.convolvers[1]!.buffer, ctx.convolvers[0]!.buffer);
      assert.notEqual(ctx.convolvers[2]!.buffer, ctx.convolvers[0]!.buffer);
    });

    it('87. a context whose createBuffer throws is asked once, however many warms and loops follow', async () => {
      const m = await ready();
      let asked = 0;
      ctx.createBuffer = () => { asked += 1; throw new Error('NotSupportedError'); };
      m.warm([ring()]);
      m.warm([ring()]);
      assert.notEqual(await m.loop(ring()), null);
      assert.notEqual(await m.loop(ring()), null);
      assert.equal(asked, 1);
      assert.equal(ctx.convolvers.length, 0, 'played dry');
    });

    describe('plateImpulse', () => {
      const rms = (a: Float32Array, from: number, to: number) => { let t = 0; for (let i = from; i < to; i++) t += a[i]! * a[i]!; return Math.sqrt(t / (to - from)); };
      const modes = (sr: number): number[] => {
        const out: number[] = [];
        for (let m = 1; m <= 5; m++) for (let n = 1; n <= 5; n++) out.push(RES.baseHz * (m * m + (n / RES.aspect) ** 2) / (1 + 1 / RES.aspect ** 2));
        return out.filter((f) => f < sr / 2 / 1.1);
      };

      it('80. it is the same on two calls, its channels differ, and it is finite throughout', () => {
        const a = plateImpulse(48000, RES);
        const b = plateImpulse(48000, RES);
        assert.equal(a.length, 2);
        assert.equal(a[0]!.length, Math.round(48000 * 0.9 * 1.5));
        for (let c = 0; c < 2; c++) assert.deepEqual(a[c], b[c]);
        assert.notDeepEqual(a[0], a[1]);
        for (const ch of a) for (const v of ch) assert.ok(Number.isFinite(v));
      });

      it('88. it uses exactly 16 modes, the lowest, in order and under the Nyquist limit over 1.1', () => {
        const ms = plateModes(48000, RES);
        assert.equal(ms.length, 16);
        assert.deepEqual(ms.map((x) => x.f), [...ms.map((x) => x.f)].sort((a, b) => a - b));
        const all = modes(48000).sort((a, b) => a - b);
        assert.ok(all.length > 16, 'there are more candidates than 16');
        ms.forEach((x, i) => assert.ok(Math.abs(x.f - all[i]!) < 1e-9));
        const low = plateModes(1000, RES);
        assert.ok(low.length < 16 && low.every((x) => x.f < 1000 / 2.2), 'a low rate drops the modes above the limit');
      });

      it('89. channel 0 matches a direct sum of the 16 modes at several indices, within 1e-4', () => {
        const sr = 48000;
        const ch = plateImpulse(sr, RES)[0]!;
        const direct: Array<{ f: number; amp: number }> = [];
        for (let m = 1; m <= 5; m++) for (let n = 1; n <= 5; n++) direct.push({ f: RES.baseHz * (m * m + (n / RES.aspect) ** 2) / (1 + 1 / RES.aspect ** 2), amp: 1 / Math.sqrt(m * n) });
        const use = direct.filter((x) => x.f < sr / 2.2).sort((a, b) => a.f - b.f).slice(0, 16);
        for (const i of [0, 1, 2, 100, 1000, 5000, 20000, 60000]) {
          let sum = 0;
          use.forEach(({ f, amp }, k) => {
            const t60 = RES.decayS / (1 + (RES.damping * f) / 1000);
            const r = Math.exp(-Math.log(1000) / (t60 * sr));
            const phase = (k * 2.399963229728653) % (2 * Math.PI);
            sum += amp * r ** i * Math.sin((2 * Math.PI * f * i) / sr + phase);
          });
          assert.ok(Math.abs(ch[i]! - sum) < 1e-4, `index ${i}: ${ch[i]} vs ${sum}`);
        }
      });

      it('81. its last tenth is below 1/100 of its first tenth in RMS', () => {
        const both = plateImpulse(48000, RES);
        assert.equal(both.length, 2);
        for (const ch of both) {
          const n = ch.length;
          assert.ok(rms(ch, n - Math.floor(n / 10), n) < rms(ch, 0, Math.floor(n / 10)) / 100);
        }
      });

      it('82. its strongest frequency, by a plain DFT of the first 4096 frames, is within 2% of a mode', () => {
        const ch = plateImpulse(48000, RES)[0]!;
        let best = 0;
        let bestMag = -1;
        for (let k = 1; k < 400; k++) {
          let re = 0;
          let im = 0;
          for (let i = 0; i < 4096; i++) { const w = (2 * Math.PI * k * i) / 4096; re += ch[i]! * Math.cos(w); im -= ch[i]! * Math.sin(w); }
          const mag = re * re + im * im;
          if (mag > bestMag) { bestMag = mag; best = k; }
        }
        const hz = (best * 48000) / 4096;
        assert.ok(modes(48000).some((f) => Math.abs(hz - f) / f < 0.02), `${hz} Hz is near a mode`);
      });
    });
  });
});

describe('mixer: a loop that starts from a point (loopFrom)', () => {
  /** The fake context decodes every file to 1.5 s. */
  it('a loop with loopFrom inside the file sets loopStart to it and loopEnd to the file\'s end', async () => {
    const m = make();
    await m.unlock();
    m.setBus('game', { on: true, volume: 100 });
    assert.notEqual(await m.loop(slot('intro', { loop: true, loopFrom: 0.5 })), null);
    const src = ctx.sources.at(-1)!;
    assert.equal(src.loop, true);
    assert.deepEqual(src.loopAssigned, [['loopStart', 0.5], ['loopEnd', 1.5]]);
  });

  for (const [what, loopFrom] of [['none', undefined], ['0', 0], ['the duration', 1.5], ['more than the duration', 3], ['-1', -1], ['NaN', NaN], ['Infinity', Infinity]] as const) {
    it(`a loop with loopFrom ${what} sets neither loop point and loops the whole file`, async () => {
      const m = make();
      await m.unlock();
      m.setBus('game', { on: true, volume: 100 });
      assert.notEqual(await m.loop(slot('whole', { loop: true, ...(loopFrom === undefined ? {} : { loopFrom }) })), null);
      const src = ctx.sources.at(-1)!;
      assert.equal(src.loop, true);
      assert.deepEqual(src.loopAssigned, []);
    });
  }

  it('a one-shot play of a slot with loopFrom sets neither loop point and does not loop', async () => {
    const m = make();
    await m.unlock();
    m.setBus('game', { on: true, volume: 100 });
    assert.notEqual(await m.play(slot('shot', { loopFrom: 0.5 })), null);
    const src = ctx.sources.at(-1)!;
    assert.equal(src.loop, false);
    assert.deepEqual(src.loopAssigned, []);
  });
});
