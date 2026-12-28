/**
 * The sound mixer: the one place the engine touches Web Audio (docs/plans/2026-11-11-laugh-track-plan.md, Task 2). It is
 * written against injected parts, `makeContext` (the narrow `AudioContextLike` slice it uses) and `fetchBytes`, so it runs
 * under node with no browser, and the page hands it the real ones.
 *
 * `play` and `loop` return promises, not values: a sound is fetched and decoded before it sounds, and both are async, so the
 * plan's `{ lengthMs } | null` is a promise of it. A `play` before `unlock()`, or any call on a bus that is off,
 * resolves null at once and fetches nothing: a one-shot marks a moment, and sounding late would be wrong. A `loop` asked for on a bus that is on before `unlock()` waits
 * for it instead, and starts then (unless its `cancelled()` is true by then, or its bus was turned off meanwhile), because a loop is a state that
 * should hold for as long as its owner keeps it, and a reader who scrolled to it before the first gesture would otherwise never hear it. A file is fetched and decoded once a page, by a play or by `warm`; a failure resolves
 * null for that play and is tried again on the next, and the mixer never throws into its caller. `warm` fetches at once and decodes
 * at the first unlock (once unlocked, at once), and a bus that is off fetches nothing until it is turned on. A play may ask for a
 * `lateMs`: if its sound cannot start within that long of the call, it is dropped and resolves null rather than sounding late. A
 * `lateMs` of 0 or less drops a play that had to wait at all (a file already decoded, with the clock unmoved, still sounds), and one that is not a finite number is ignored.
 *
 * `fadeMs` on `play` is the cross-fade between sounds of one group, so it does nothing without a `group`. A group holds up to `voices`
 * voices (1 when the play names none) and fades out its oldest to make room for a new one; a sound in no group overlaps whatever else
 * sounds. The two buses meet in a limiter before the speakers, so overlapping sounds press down instead of clipping, and a sound at or under
 * -1 dBFS passes it unchanged (where a context cannot make one, the buses go straight to the speakers). No voice ever steps, though: a voice starts at 0 and ramps to its level, and ramps back to 0 when
 * it ends or is replaced, over at least `EDGE_MS`, because a level that jumps is a click in the speaker. A play may ask for a `tailMs`,
 * a fade to nothing over the last of its file, so a take ends by fading, not by stopping. A play may ask for a `rate`, the speed its file plays at (pitch
 * with it, as a tape's); its ramps, its natural end and the length it answers are of the file as heard at that rate; a rate that is not a finite number
 * above 0 is read as 1, and a context whose sources have no rate plays at 1. A bus's volume moves to its new level over
 * a few milliseconds for the same reason. Each slot's `gain` multiplies the level its voice ramps to, so an instance levels its files
 * against each other (a gain that is not a finite number above 0 is read as 1; a play's own `gain` multiplies it for that one play, read the same way and at most 1). A level the caller hands in that is not a finite number (a bus's volume, a loop's `setGain`) is read as 0, since a param throws on it.
 *
 * A slot that carries `bytes` is a sound the instance makes itself (a generated hiss): the mixer asks it for its WAV in place of fetching `src`, and decodes, caches and plays it as a file's.
 *
 * A media element (a video's own sound) is routed through the graph by `element`: its source is made once per element (a second would throw), through a
 * gain of its own that starts at 0 into the bus, and the element is unmuted only after it is connected, so the browser's autoplay rules let the picture run
 * before the unlock. A context that cannot make a source, or throws, leaves it muted. Unlike a loop, a bus turned off does not end it: the bus's level is 0
 * and the element plays on. `stop` fades its gain and then mutes it.
 *
 * A loop's slot may ask for a tone filter (`tone`: a lowpass between its source and voice, which its handle's `setTone` moves) and a ring (`resonance`: after its volume, its voice is also sent through a convolver holding a plate's
 * impulse, built once when the slot warms, into the bus through a wet gain). The ring's nodes are cut only once its tail has died after the loop ends. A context that cannot make a filter, a convolver or a buffer plays it plain.
 *
 * A loop's slot may name a `loopFrom`: the source then plays the file from its beginning once and repeats from there to its end (its `loopStart` and `loopEnd` are set only then, and a `loopFrom` that is not a finite number above 0 and below the file's length loops the whole file). A one-shot play ignores it.
 *
 * Engine code: it names no card and no instance.
 */
import type { SoundBus, SoundSlot } from './types.ts';
/** The range a loop's tone filter moves in, in Hz; it starts open. */
const TONE_MIN_HZ = 20;
const TONE_MAX_HZ = 20000;
/** The time constant of a loop's gain and tone changes, in seconds, where its slot gives no `glideMs`; and of its rate changes always. */
const GLIDE_S = 0.05;
const RATE_GLIDE_S = 0.03;
/** The shortest ramp any voice gets in or out, in milliseconds. */
export const EDGE_MS = 8;
/** The limiter's settings: a sound at or under its threshold passes unchanged, and a pile of them is pressed down instead of clipping. */
export const LIMITER = { threshold: -1, knee: 0, ratio: 20, attack: 0.002, release: 0.1 } as const;
export interface AudioParamLike { value: number; cancelScheduledValues(t: number): unknown; setValueAtTime(v: number, t: number): unknown; linearRampToValueAtTime(v: number, t: number): unknown; setTargetAtTime(v: number, t: number, c: number): unknown }
export interface GainNodeLike { gain: AudioParamLike; connect(to: unknown): unknown; disconnect(to?: unknown): unknown }
export interface CompressorLike { threshold: { value: number }; knee: { value: number }; ratio: { value: number }; attack: { value: number }; release: { value: number }; connect(to: unknown): unknown; disconnect(): unknown }
export interface SourceLike { /** Absent on a context that cannot change a source's rate, which then plays at 1. */ playbackRate?: AudioParamLike; buffer: unknown; loop: boolean; /** Absent on a fake that has none; a real source has both. */ loopStart?: number; loopEnd?: number; onended: (() => void) | null; connect(to: unknown): unknown; disconnect(): unknown; start(when?: number): unknown; stop(when?: number): unknown }
/** The slice of a media element (a video's, an audio's) the mixer touches: whether it sounds on its own. */
export interface MediaElementLike { muted: boolean }
/** `disconnect(to)` drops one connection and leaves the others (a bare `disconnect()` drops all). */
export interface MediaSourceLike { connect(to: unknown): unknown; disconnect(to?: unknown): unknown }
export interface AudioContextLike {
  readonly currentTime: number; readonly destination: unknown;
  /** The context's own state (`'running'` once it sounds); a browser may run it before the `resume()` promise settles, or never settle it. */
  readonly state?: string;
  resume(): Promise<void>; suspend(): Promise<void>;
  /** The promise form, or the legacy callback form (old WebKit) that returns nothing: the mixer takes either. */
  decodeAudioData(bytes: ArrayBuffer, ok?: (b: { readonly duration: number }) => void, fail?: (e: unknown) => void): Promise<{ readonly duration: number }> | void;
  createGain(): GainNodeLike; createBufferSource(): SourceLike;
  /** Absent on a browser with no media source: an element is then left muted. */
  createMediaElementSource?(el: MediaElementLike): MediaSourceLike;
  /** Absent on an old WebKit: the buses then connect straight to the destination. */
  createDynamicsCompressor?(): CompressorLike;
  /** The three below are absent on a context that cannot make them: a loop then plays without its tone filter or its ring. */
  readonly sampleRate?: number;
  createBiquadFilter?(): FilterLike;
  createConvolver?(): ConvolverLike;
  createBuffer?(channels: number, length: number, rate: number): ImpulseBufferLike;
}
export interface FilterLike { type: string; frequency: AudioParamLike; Q: AudioParamLike; connect(to: unknown): unknown; disconnect(): unknown }
export interface ConvolverLike { buffer: unknown; normalize: boolean; connect(to: unknown): unknown; disconnect(): unknown }
export interface ImpulseBufferLike { getChannelData(i: number): Float32Array }
export interface MixerDeps { makeContext(): AudioContextLike; fetchBytes(src: string): Promise<ArrayBuffer>; now?: () => number }
/** Why a loop ended: its own `stop`, its bus turned off, or another sound of its group replacing it. */
export type LoopStop = 'stopped' | 'bus' | 'replaced';
/**
 * `setRate(r)` moves the loop's playback speed (pitch with it) toward `r` over 30 ms; `setTone(hz)` moves its lowpass toward `hz` (clamped to 20..20 000) over the slot's glide.
 * Each does nothing for a value that is not a finite number above 0, for a stopped loop, and where the loop has no rate or no tone filter.
 */
export interface LoopHandle { setGain(g: number): void; setRate(r: number): void; setTone(hz: number): void; stop(fadeMs: number): void }
export interface Mixer {
  setBus(bus: SoundBus, s: { on: boolean; volume: number }): void;
  /**
   * Resolves whether the mixer is now unlocked: false when the browser refused, so the next gesture may try again. Each call asks the context to
   * resume, synchronously, so it is inside the gesture; a context already `'running'` after that is unlocked at once, and any resume that resolves
   * unlocks the mixer and settles every call still waiting (a resume the browser never answers is then no one's problem).
   */
  unlock(): Promise<boolean>; suspend(): Promise<void>; resume(): Promise<void>;
  /** Whether the first unlock has happened; it never goes back (a suspended tab is still unlocked). */
  unlocked(): boolean;
  /** Tell `fn` once, at the first unlock (a listener that throws does not keep the others from hearing); returns the way to stop. Nothing is told for an unlock already past. */
  onUnlock(fn: () => void): () => void;
  warm(slots: readonly SoundSlot[]): void;
  play(slot: SoundSlot, o?: { group?: string; fadeMs?: number; tailMs?: number; lateMs?: number; voices?: number; rate?: number; gain?: number }): Promise<{ lengthMs: number } | null>;
  /**
   * A loop starts at gain 0, silent until its owner's `setGain` raises it. `cancelled` is asked once the sound is decoded: true resolves null
   * with no source made and no group voice replaced, for an owner that gave up while the file loaded.
   * Asked before the unlock on a bus that is on, a loop waits for the unlock and then goes the same way (a one-shot does not wait: it would sound late).
   * Each such request first drops the waiting loops whose `cancelled()` is true (they resolve null), so only the loops still wanted are held.
   * A bus that is off answers null at once, and a bus turned off while a loop waits answers null at the unlock.
   */
  loop(slot: SoundSlot, o?: { group?: string; onStop?: (why: LoopStop) => void; cancelled?: () => boolean }): Promise<LoopHandle | null>;
  /**
   * Routes a media element's sound through the graph: its own gain into `bus`'s node, so the bus's setting, the limiter and the handle's `setGain`
   * rule it. It returns at once. The handle works before the mixer is unlocked (the latest `setGain` wins). The element stays as it is, muted,
   * so the picture may play. At the unlock the element gets its source (made once per element, since a second would throw).
   * The gain then ramps from 0, and only after that is the element unmuted.
   * A second `element` on the same element takes it over. The first's voice fades out over `EDGE_MS` and is disconnected, and the first handle's `setGain` and `stop` then do nothing.
   * A context that cannot make a source, or throws, leaves the element muted and the handle inert.
   * A bus turned off ends nothing: its level is 0 and the element keeps playing.
   * `stop` fades it out and mutes it.
   */
  element(el: MediaElementLike, bus: SoundBus, o?: { gain?: number }): LoopHandle;
}
type Resonance = NonNullable<SoundSlot['resonance']>;
/** The lowest modes a plate impulse holds, and how far under the Nyquist limit the highest may lie. */
const PLATE_MODES = 16;
const PLATE_HEADROOM = 1.1;
/** The golden angle: phases spaced by it never line up, and are the same on every build. */
const GOLDEN_ANGLE = 2.399963229728653;
/** The plate's modes in rising order: the 16 lowest of f_mn = baseHz x (m^2 + (n/aspect)^2) / (1 + 1/aspect^2), m and n from 1 to 5, below the Nyquist limit over 1.1, each with its amplitude 1/sqrt(m n). */
export function plateModes(sampleRate: number, resonance: Resonance): Array<{ f: number; amp: number }> {
  const modes: Array<{ f: number; amp: number }> = [];
  for (let m = 1; m <= 5; m++) {
    for (let n = 1; n <= 5; n++) {
      const f = (resonance.baseHz * (m * m + (n / resonance.aspect) ** 2)) / (1 + 1 / resonance.aspect ** 2);
      if (f < sampleRate / 2 / PLATE_HEADROOM) modes.push({ f, amp: 1 / Math.sqrt(m * n) });
    }
  }
  modes.sort((a, b) => a.f - b.f);
  return modes.slice(0, PLATE_MODES);
}
/**
 * The impulse of a metal plate on a frame, as two channels: its 16 lowest modes (f_mn = baseHz x (m^2 + (n/aspect)^2) / (1 + 1/aspect^2), m and n from 1 to 5, below the Nyquist limit
 * over 1.1), each a damped sine of amplitude 1/sqrt(m n) whose 60 dB decay is decayS / (1 + damping x f / 1000), over decayS x 1.5 seconds. The phases are fixed (a golden-angle
 * sequence per mode, offset in the second channel), so the impulse is the same on every build. Each mode runs by the damped resonator recurrence y[i] = 2r cos(w) y[i-1] - r^2 y[i-2],
 * so no sine or exponential is taken per sample (a direct sum took about 160 ms in a browser).
 */
export function plateImpulse(sampleRate: number, resonance: Resonance): Float32Array[] {
  const length = Math.max(1, Math.round(sampleRate * resonance.decayS * 1.5));
  const modes = plateModes(sampleRate, resonance);
  return [0, 1].map((channel) => {
    const out = new Float32Array(length);
    modes.forEach(({ f, amp }, k) => {
      const t60 = resonance.decayS / (1 + (resonance.damping * f) / 1000);
      const r = Math.exp(-Math.log(1000) / (t60 * sampleRate));
      const w = (2 * Math.PI * f) / sampleRate;
      const phase = (k * GOLDEN_ANGLE + channel * (Math.PI / 2 + 0.7)) % (2 * Math.PI);
      const a = 2 * r * Math.cos(w);
      const b = r * r;
      /* Seeded from the sine's value at i = 0 and its (extended) value at i = -1, so y[1] comes out as amp x r x sin(w + phase). */
      let y1 = amp * Math.sin(phase);
      let y2 = (amp * Math.sin(phase - w)) / r;
      out[0]! += y1;
      for (let i = 1; i < length; i++) {
        const y = a * y1 - b * y2;
        out[i]! += y;
        y2 = y1;
        y1 = y;
      }
    });
    return out;
  });
}
interface Voice { source: SourceLike; end(fadeMs: number): void }
export function createMixer(deps: MixerDeps): Mixer {
  /** The context once made; `ctx` is the same context once it has resumed, and only then may anything sound. */
  let made: AudioContextLike | null = null;
  let ctx: AudioContextLike | null = null;
  /** The unlock() calls whose resume has not answered yet; the first resume that resolves (or a context seen running) settles them all as unlocked.
   * Bounded by the gestures made before the first unlock; it is emptied then, and nothing is added after. */
  const waiting = new Set<(unlocked: boolean) => void>();
  /** Who asked to be told at the first unlock; emptied by it, so each listener is told at most once. */
  const unlockListeners = new Set<() => void>();
  const buses: Record<SoundBus, { on: boolean; volume: number; node: GainNodeLike | null }> = {
    game: { on: false, volume: 100, node: null },
    interface: { on: false, volume: 100, node: null },
  };
  const loops: Record<SoundBus, Set<(why: LoopStop) => void>> = { game: new Set(), interface: new Set() };
  /** A group's voices, oldest first, each with the way to end it over `fadeMs` (a play fades out, a loop stops). A voice leaves the list when its source ends. A play's fade-out ends by its file's end, but never takes less than `EDGE_MS`, so a play replaced in its last few milliseconds outlasts its file by up to that. */
  const groups = new Map<string, Voice[]>();
  /** The output both buses connect to, by context: the limiter, or the destination where there is none. */
  const outputs = new WeakMap<AudioContextLike, unknown>();
  /** A file's fetch, by src; it needs no context. `decodeAudioData` detaches the bytes it is given, so an entry goes once its decode starts. */
  const bytes = new Map<string, Promise<ArrayBuffer | null>>();
  /** A file's decode, by src; filled only once a context exists. */
  const buffers = new Map<string, Promise<{ readonly duration: number } | null>>();
  /** Every slot `warm` was asked for, by bus and src together (two slots may share a src on different buses, and keyed by src alone one would hide the other from its bus turning on), so a bus turned on or an unlock can warm them again. */
  const warmed = new Map<string, SoundSlot>();
  /** A resonance slot's impulse buffer, by its src and the resonance's numbers; built once, when the slot warms (or at its first loop if that came first), never in the middle of a scrub. */
  const impulses = new Map<string, ImpulseBufferLike | null>();
  /** An element's source, made once, because a second `createMediaElementSource` on one element throws. */
  const mediaSources = new WeakMap<MediaElementLike, MediaSourceLike>();
  /** The latest handle made for an element: a stop's late mute is its own only while no later handle took the element over. */
  const owners = new WeakMap<MediaElementLike, object>();
  /** An element's live voice gain: the one its source feeds, which a later handle on the element supersedes. */
  const voices = new WeakMap<MediaElementLike, GainNodeLike>();
  /** The elements given before the unlock, each with the way to attach it; emptied at the unlock, and a handle's stop takes its own out. Bounded by the elements a page makes before its first gesture. */
  const unattached = new Set<(c: AudioContextLike) => void>();
  /** The loops asked for before the unlock, each with the way to wake it; `open` empties the set, and each new request first drops the cancelled ones, so it holds only the loops still wanted. */
  const loopsBeforeUnlock = new Set<{ cancelled?: () => boolean; go: () => void }>();
  /** The mixer's clock in milliseconds (the context's own clock, in seconds, is always `c.currentTime`). */
  const clockMs = deps.now ?? (() => performance.now());

  /** A bus's level: 0 when it is off or its volume is not a finite number (a NaN handed to a param throws), else the volume over 100, clamped to 0..1. */
  const level = (b: SoundBus): number => (buses[b].on && Number.isFinite(buses[b].volume) ? Math.min(Math.max(buses[b].volume, 0), 100) / 100 : 0);
  /** A slot's own level: its `gain`, or 1 when it has none or it is not a finite number above 0. */
  const gainOf = (slot: SoundSlot): number => (typeof slot.gain === 'number' && Number.isFinite(slot.gain) && slot.gain > 0 ? slot.gain : 1);
  /** What the buses connect to, made once a context: a limiter into the destination, or the destination itself where the context cannot make one or it throws. */
  function output(c: AudioContextLike): unknown {
    if (outputs.has(c)) return outputs.get(c);
    let out: unknown = c.destination;
    try {
      const comp = c.createDynamicsCompressor?.();
      if (comp) {
        for (const k of Object.keys(LIMITER) as Array<keyof typeof LIMITER>) comp[k].value = LIMITER[k];
        comp.connect(c.destination);
        out = comp;
      }
    } catch { out = c.destination; }
    outputs.set(c, out);
    return out;
  }
  /** Take a voice out of its group's list, by its source, and drop the group when it is empty. */
  function leave(group: string, source: SourceLike): void {
    const list = groups.get(group);
    if (!list) return;
    const rest = list.filter((v) => v.source !== source);
    if (rest.length) groups.set(group, rest); else groups.delete(group);
  }
  function busNode(c: AudioContextLike, b: SoundBus): GainNodeLike {
    let node = buses[b].node;
    if (!node) {
      node = c.createGain();
      node.gain.value = level(b);
      node.connect(output(c));
      buses[b].node = node;
    }
    return node;
  }
  /** Decode with either form of the API: a promise, or the callbacks an old WebKit context takes instead. */
  function decode(c: AudioContextLike, data: ArrayBuffer): Promise<{ readonly duration: number }> {
    return new Promise((resolve, reject) => {
      const r = c.decodeAudioData(data, resolve, reject);
      if (r && typeof r.then === 'function') r.then(resolve, reject);
    });
  }
  /** The file's bytes: the fetch under way or done, else a new one (for a slot that makes its own, the making). A failure forgets both caches for the src, so the next call fetches again. */
  function fetched(src: string, make?: () => ArrayBuffer): Promise<ArrayBuffer | null> {
    let pending = bytes.get(src);
    if (!pending) {
      pending = (make ? Promise.resolve().then(make) : deps.fetchBytes(src)).catch(() => {
        bytes.delete(src);
        buffers.delete(src);
        return null;
      });
      bytes.set(src, pending);
    }
    return pending;
  }
  function decoded(c: AudioContextLike, src: string, make?: () => ArrayBuffer): Promise<{ readonly duration: number } | null> {
    let pending = buffers.get(src);
    if (!pending) {
      pending = fetched(src, make).then((b) => {
        if (!b) return null;
        bytes.delete(src);
        return decode(c, b);
      }).catch(() => {
        bytes.delete(src);
        buffers.delete(src);
        return null;
      });
      buffers.set(src, pending);
    }
    return pending;
  }
  /** The mixer is unlocked: the context may sound, the warmed files decode, and every unlock() still waiting is answered true. */
  function open(c: AudioContextLike): void {
    if (!ctx) {
      ctx = c;
      for (const slot of warmed.values()) warmSlot(slot);
      const asleep = [...loopsBeforeUnlock];
      loopsBeforeUnlock.clear();
      for (const l of asleep) l.go();
      const attach = [...unattached];
      unattached.clear();
      for (const a of attach) a(c);
      const told = [...unlockListeners];
      unlockListeners.clear();
      for (const fn of told) { try { fn(); } catch { /* one listener's failure is its own; the others still hear */ } }
    }
    const settle = [...waiting];
    waiting.clear();
    for (const w of settle) w(true);
  }
  /** A slot's impulse buffer: the cached one, else built now; null where the slot has no resonance, the numbers are not usable, or the context cannot make a buffer. Never throws. */
  function impulseFor(c: AudioContextLike, slot: SoundSlot): ImpulseBufferLike | null {
    const res = slot.resonance;
    const rate = c.sampleRate;
    if (!res || !c.createBuffer || typeof rate !== 'number' || !Number.isFinite(rate) || rate <= 0) return null;
    if (![res.baseHz, res.decayS, res.aspect, res.wet].every((n) => Number.isFinite(n) && n > 0) || !Number.isFinite(res.damping) || res.damping < 0) return null;
    /* `wet` does not shape the impulse, so it is not in the key. */
    const key = `${slot.src}|${res.baseHz}|${res.decayS}|${res.damping}|${res.aspect}`;
    if (impulses.has(key)) return impulses.get(key) ?? null;
    let buffer: ImpulseBufferLike | null = null;
    try {
      const channels = plateImpulse(rate, res);
      const made = c.createBuffer(channels.length, channels[0]!.length, rate);
      channels.forEach((data, i) => made.getChannelData(i).set(data));
      buffer = made;
    } catch { buffer = null; }
    /* A failed build is remembered too, so a context that cannot make the buffer is not asked again at every warm and loop. */
    impulses.set(key, buffer);
    return buffer;
  }
  /** Fetch a warmed slot's bytes if nothing holds its src, and decode it if there is a context. Never throws, makes no context. */
  function warmSlot(slot: SoundSlot): void {
    try {
      if (!buses[slot.bus].on) return;
      if (ctx) { void decoded(ctx, slot.src, slot.bytes); impulseFor(ctx, slot); }
      else if (!bytes.has(slot.src) && !buffers.has(slot.src)) void fetched(slot.src, slot.bytes);
    } catch { /* a warm never throws */ }
  }
  /** Take a gain from where it is now down to 0 at `at`, replacing whatever was scheduled. */
  function rampToZero(g: GainNodeLike, now: number, at: number): void {
    g.gain.cancelScheduledValues(now);
    g.gain.setValueAtTime(g.gain.value, now);
    g.gain.linearRampToValueAtTime(0, at);
  }
  /** Cut an element's voice out of the graph: off its bus, and the source no longer feeds it. Safe to repeat. */
  function release(source: MediaSourceLike, voice: GainNodeLike): void {
    try { source.disconnect(voice); } catch { /* already apart */ }
    try { voice.disconnect(); } catch { /* already apart */ }
  }
  /**
   * Fade a voice out over `fadeMs` and stop its source then; the source's end disconnects both, once, whichever of the natural end or this
   * stop comes first. A played voice has a natural end (`naturalEnd`, on the context's clock) and its source stops there on its own, so
   * the ramp is shortened to finish by it: a ramp still partway down when the source ends is a click. The ramp is never shorter than
   * `EDGE_MS`, so a voice replaced in its last few milliseconds, or after its end, still ramps over a real interval. A loop has no end.
   */
  function fadeOut(c: AudioContextLike, voice: GainNodeLike, source: SourceLike, fadeMs: number, naturalEnd?: number): void {
    const now = c.currentTime;
    const edge = EDGE_MS / 1000;
    const wanted = Math.max(fadeMs, EDGE_MS) / 1000;
    const at = now + (naturalEnd === undefined ? wanted : Math.min(wanted, Math.max(naturalEnd - now, edge)));
    rampToZero(voice, now, at);
    source.stop(at);
  }
  /**
   * Build a voice (source through its own gain into the bus) for a decoded buffer, started now. It always starts at 0. A play ramps to the
   * slot's level over `fadeInMs` (at least `EDGE_MS`, at most half the file) and then, over its last `tailMs` (at least `EDGE_MS`), back to 0.
   * The tail never starts inside the fade-in: it starts at the later of "`tailMs` before the end" and "the end of the ramp up", so a tail as
   * long as the file, or a file shorter than fade-in plus tail, still ramps up fully and then down, and neither is a step (a level set at the
   * start of the fade-in would be the click the ramps exist to remove). A loop gets no ramp up and no tail, and stays silent until its owner's `setGain`.
   * A looped slot with `tone` gets a lowpass between source and voice, where the context can make one (the ring's send is wired by `loop`, after this returns, from the voice).
   * A play also returns its natural end (a loop has none), which a later fade-out needs. "The file" is the file as heard at `rate`: a play at
   * 1.25 lasts 0.8 of its file, and its ramps and end follow; a source with no `playbackRate` plays at 1 whatever is asked.
   */
  function start(c: AudioContextLike, slot: SoundSlot, buffer: { readonly duration: number }, looped: boolean, fadeInMs: number, tailMs = 0, rate = 1, gain = 1) {
    const bus = busNode(c, slot.bus);
    const source = c.createBufferSource();
    const voice = c.createGain();
    /* A loop's tone filter sits between its source and its voice; where the context cannot make one the loop is unfiltered. */
    let filter: FilterLike | null = null;
    if (looped && slot.tone && c.createBiquadFilter) {
      try {
        filter = c.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.value = TONE_MAX_HZ;
        filter.Q.value = 0; // a lowpass's Q is in dB: 0 dB is a gentle knee with no resonant peak. The audition ran the default (1 dB), and the difference is inaudible.
      } catch { filter = null; }
    }
    source.buffer = buffer;
    source.loop = looped;
    if (looped && typeof slot.loopFrom === 'number' && Number.isFinite(slot.loopFrom) && slot.loopFrom > 0 && slot.loopFrom < buffer.duration) {
      source.loopStart = slot.loopFrom;
      source.loopEnd = buffer.duration;
    }
    const now = c.currentTime;
    const heard = source.playbackRate ? rate : 1;
    if (source.playbackRate && heard !== 1) source.playbackRate.setValueAtTime(heard, now);
    const duration = buffer.duration / heard;
    voice.gain.setValueAtTime(0, now);
    const naturalEnd = looped ? undefined : now + duration;
    if (naturalEnd !== undefined) {
      const level = gainOf(slot) * gain;
      const fadeIn = Math.min(Math.max(fadeInMs, EDGE_MS) / 1000, duration / 2);
      const tail = Math.max(tailMs, EDGE_MS) / 1000;
      const rampedUp = now + fadeIn;
      voice.gain.linearRampToValueAtTime(level, rampedUp);
      voice.gain.setValueAtTime(level, Math.max(naturalEnd - tail, rampedUp));
      voice.gain.linearRampToValueAtTime(0, naturalEnd);
    }
    if (filter) { source.connect(filter); filter.connect(voice); } else source.connect(voice);
    voice.connect(bus);
    source.onended = () => { source.disconnect(); filter?.disconnect(); voice.disconnect(); };
    source.start();
    return { source, voice, filter, bus, naturalEnd, duration };
  }
  /** Both entry points' shared gate: null where nothing may sound, else the context and the decoded buffer. */
  async function ready(slot: SoundSlot) {
    const c = ctx;
    if (!c || !buses[slot.bus].on) return null;
    const buffer = await decoded(c, slot.src, slot.bytes);
    if (!buffer || ctx !== c || !buses[slot.bus].on) return null;
    return { c, buffer };
  }

  return {
    unlocked: () => ctx !== null,
    onUnlock(fn) {
      if (!ctx) unlockListeners.add(fn);
      return () => { unlockListeners.delete(fn); };
    },
    warm(slots) {
      for (const slot of slots) {
        try { warmed.set(`${slot.bus}\n${slot.src}`, slot); } catch { continue; }
        warmSlot(slot);
      }
    },
    setBus(bus, s) {
      buses[bus].on = s.on;
      buses[bus].volume = s.volume;
      const node = buses[bus].node;
      if (node && made) {
        const now = made.currentTime;
        node.gain.cancelScheduledValues(now);
        node.gain.setValueAtTime(node.gain.value, now);
        node.gain.setTargetAtTime(level(bus), now, 0.015);
      } else if (node) node.gain.value = level(bus);
      if (s.on) { for (const slot of warmed.values()) if (slot.bus === bus) warmSlot(slot); }
      else for (const end of [...loops[bus]]) end('bus');
    },
    unlock() {
      if (ctx) return Promise.resolve(true);
      let c: AudioContextLike;
      let asked: Promise<void>;
      try {
        made ??= deps.makeContext();
        c = made;
        asked = Promise.resolve(c.resume());
        asked.catch(() => { /* a refusal is read below where it matters, and never left unhandled */ });
      } catch { /* a browser that refuses leaves the mixer locked; the next gesture tries again */ return Promise.resolve(false); }
      if (c.state === 'running') { open(c); return Promise.resolve(true); }
      return new Promise<boolean>((resolve) => {
        const waiter = (unlocked: boolean): void => resolve(unlocked);
        waiting.add(waiter);
        asked.then(() => open(c), () => { if (waiting.delete(waiter)) resolve(false); });
      });
    },
    async suspend() { try { await made?.suspend(); } catch { /* nothing to suspend */ } },
    async resume() { try { await made?.resume(); } catch { /* nothing to resume */ } },
    async play(slot, o = {}) {
      try {
        const asked = clockMs();
        const r = await ready(slot);
        if (!r) return null;
        if (typeof o.lateMs === 'number' && Number.isFinite(o.lateMs) && clockMs() - asked > o.lateMs) return null;
        const { c, buffer } = r;
        const fadeMs = o.fadeMs ?? 0;
        const cap = typeof o.voices === 'number' && Number.isFinite(o.voices) && o.voices >= 1 ? Math.floor(o.voices) : 1;
        if (o.group !== undefined) {
          /* Read the list again each pass: a voice's end may leave the group itself (a loop does), and each voice ends once. */
          for (let list = groups.get(o.group); list && list.length >= cap; list = groups.get(o.group)) {
            const oldest = list[0]!;
            leave(o.group, oldest.source);
            oldest.end(fadeMs);
          }
        }
        const rate = typeof o.rate === 'number' && Number.isFinite(o.rate) && o.rate > 0 ? o.rate : 1;
        const { source, voice, naturalEnd, duration } = start(c, slot, buffer, false, o.group === undefined ? 0 : fadeMs, o.tailMs, rate, typeof o.gain === 'number' && Number.isFinite(o.gain) && o.gain > 0 ? Math.min(o.gain, 1) : 1);
        if (o.group !== undefined) {
          const group = o.group;
          groups.set(group, [...(groups.get(group) ?? []), { source, end: (ms) => fadeOut(c, voice, source, ms, naturalEnd) }]);
          const done = source.onended;
          source.onended = () => { leave(group, source); done?.(); };
        }
        return { lengthMs: Math.round(duration * 1000) };
      } catch { return null; }
    },
    element(el, bus, o = {}) {
      const own = typeof o.gain === 'number' && Number.isFinite(o.gain) && o.gain > 0 ? o.gain : 1;
      let kept = 0;
      let stopped = false;
      let node: GainNodeLike | null = null;
      let at: AudioContextLike | null = null;
      const me = {};
      owners.set(el, me);
      const attach = (c: AudioContextLike): void => {
        if (stopped) return;
        try {
          if (!c.createMediaElementSource) return;
          let source = mediaSources.get(el);
          if (!source) { source = c.createMediaElementSource(el); mediaSources.set(el, source); }
          const voice = c.createGain();
          const now = c.currentTime;
          voice.gain.setValueAtTime(0, now);
          voice.gain.linearRampToValueAtTime(kept * own, now + EDGE_MS / 1000);
          /* The superseded voice keeps its feed while it fades out over EDGE_MS and is cut after: a cut now would click. */
          const old = voices.get(el);
          if (old && old !== voice) {
            rampToZero(old, now, now + EDGE_MS / 1000);
            setTimeout(() => release(source, old), EDGE_MS);
          }
          source.connect(voice);
          voice.connect(busNode(c, bus));
          voices.set(el, voice);
          node = voice;
          at = c;
          el.muted = false;
        } catch { node = null; }
      };
      if (ctx) attach(ctx); else unattached.add(attach);
      return {
        setGain(g) {
          kept = typeof g === 'number' && Number.isFinite(g) ? Math.min(Math.max(g, 0), 1) : 0;
          if (stopped || !node || !at || voices.get(el) !== node) return;
          const now = at.currentTime;
          node.gain.cancelScheduledValues(now);
          node.gain.setValueAtTime(node.gain.value, now);
          node.gain.setTargetAtTime(kept * own, now, 0.05);
        },
        setRate() { /* a media element plays at its own rate */ },
        setTone() { /* and has no tone filter */ },
        stop(fadeMs) {
          if (stopped) return;
          stopped = true;
          unattached.delete(attach);
          /* A superseded voice is already fading out and will be released; a re-ramp would be cut by that release. */
          if (!node || !at || voices.get(el) !== node) return;
          const wanted = Math.max(typeof fadeMs === 'number' && Number.isFinite(fadeMs) ? fadeMs : 0, EDGE_MS);
          const now = at.currentTime;
          const voice = node;
          rampToZero(voice, now, now + wanted / 1000);
          /* Cut once the ramp is down (a cut at once would click), and muted too if no later handle took the element over. */
          setTimeout(() => {
            const source = mediaSources.get(el);
            if (source) release(source, voice);
            try { if (owners.get(el) === me) el.muted = true; } catch { /* a stopped element is silent by its gain already */ }
          }, wanted);
        },
      };
    },
    async loop(slot, o = {}) {
      try {
        if (!ctx && buses[slot.bus].on) {
          /* A waiter that gave up is woken to answer null (ctx is still null, so `ready` says so) and leaves the set, so a reader scrolling past many posts holds only the live ones. */
          for (const l of [...loopsBeforeUnlock]) {
            let gone = false;
            try { gone = l.cancelled?.() === true; } catch { gone = true; }
            if (gone) { loopsBeforeUnlock.delete(l); l.go(); }
          }
          await new Promise<void>((go) => { loopsBeforeUnlock.add({ cancelled: o.cancelled, go }); });
        }
        const r = await ready(slot);
        if (!r || o.cancelled?.()) return null;
        const { c, buffer } = r;
        if (o.group !== undefined) for (const v of [...(groups.get(o.group) ?? [])]) v.end(0);
        const { source, voice, filter, bus } = start(c, slot, buffer, true, 0);
        const glide = typeof slot.glideMs === 'number' && Number.isFinite(slot.glideMs) && slot.glideMs > 0 ? slot.glideMs / 1000 : GLIDE_S;
        /* The ring: voice into a convolver holding the plate's impulse, through a wet gain, into the bus. The voice stays dry into the bus too. */
        let ring: { convolver: ConvolverLike; wet: GainNodeLike } | null = null;
        const impulse = slot.resonance && c.createConvolver ? impulseFor(c, slot) : null;
        if (impulse && slot.resonance) {
          let convolver: ConvolverLike | null = null;
          let wet: GainNodeLike | null = null;
          try {
            convolver = c.createConvolver!();
            convolver.normalize = true; // before the buffer: the impulse is scaled to unit power, which is the level the owner heard at wet 0.3
            wet = c.createGain();
            convolver.buffer = impulse;
            wet.gain.value = slot.resonance.wet;
            voice.connect(convolver);
            convolver.connect(wet);
            wet.connect(bus);
            ring = { convolver, wet };
            /* The source ending cuts only the dry path: the voice keeps feeding the convolver until its tail has died. */
            source.onended = () => { source.disconnect(); filter?.disconnect(); try { voice.disconnect(bus); } catch { /* already apart */ } };
          } catch {
            /* A half-wired ring is cut whole, so the loop plays dry with nothing left on the convolver. */
            ring = null;
            try { if (convolver) voice.disconnect(convolver); } catch { /* not connected */ }
            try { convolver?.disconnect(); } catch { /* not connected */ }
            try { wet?.disconnect(); } catch { /* not connected */ }
          }
        }
        let stopped = false;
        const end = (why: LoopStop, fadeMs: number): void => {
          if (stopped) return;
          stopped = true;
          loops[slot.bus].delete(endNow);
          if (o.group !== undefined) leave(o.group, source);
          fadeOut(c, voice, source, fadeMs);
          if (ring && slot.resonance) {
            const rung = ring;
            const after = Math.max(typeof fadeMs === 'number' && Number.isFinite(fadeMs) ? fadeMs : 0, EDGE_MS) + slot.resonance.decayS * 1500;
            setTimeout(() => { for (const n of [voice, rung.convolver, rung.wet]) { try { n.disconnect(); } catch { /* already apart */ } } }, after);
          }
          o.onStop?.(why);
        };
        const endNow = (why: LoopStop): void => end(why, 0);
        const handle: LoopHandle = {
          setGain(g) {
            if (stopped) return;
            const now = c.currentTime;
            voice.gain.cancelScheduledValues(now);
            voice.gain.setValueAtTime(voice.gain.value, now);
            voice.gain.setTargetAtTime((typeof g === 'number' && Number.isFinite(g) ? Math.min(Math.max(g, 0), 1) : 0) * gainOf(slot), now, glide);
          },
          setRate(r) {
            if (stopped || !source.playbackRate || typeof r !== 'number' || !Number.isFinite(r) || r <= 0) return;
            source.playbackRate.setTargetAtTime(r, c.currentTime, RATE_GLIDE_S);
          },
          setTone(hz) {
            if (stopped || !filter || typeof hz !== 'number' || !Number.isFinite(hz) || hz <= 0) return;
            filter.frequency.setTargetAtTime(Math.min(Math.max(hz, TONE_MIN_HZ), TONE_MAX_HZ), c.currentTime, glide);
          },
          stop(fadeMs) { end('stopped', fadeMs); },
        };
        loops[slot.bus].add(endNow);
        if (o.group !== undefined) groups.set(o.group, [{ source, end: (ms) => end('replaced', ms) }]);
        return handle;
      } catch { return null; }
    },
  };
}
