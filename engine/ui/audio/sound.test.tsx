/**
 * The page sound (Laugh Track plan, Task 4), with the mixer's deps faked: no context before a gesture; a game sound with its bus off
 * says its caption and fetches nothing; a gesture unlocks once; a hidden tab suspends; the preference reaches the buses; an unknown key
 * throws in development.
 */
import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { KayfaProvider, type Kayfa } from '../context.tsx';
import { captions } from './captions.ts';
import { CAPTION_MS, createSound, HELD_FROM, resetSound, setSoundPreference, useSound, useSoundUnlocked, useVisitorSound, useVisitorStage, useWarmSounds } from './sound.ts';
import type { AudioContextLike, GainNodeLike, SourceLike } from './mixer.ts';
import type { SoundSlot } from './types.ts';

/** Every `warm` the page's mixer is asked for, so a test can tell a hook that warmed again from a mixer that merely deduped it. */
const warmed = vi.hoisted(() => ({ calls: [] as unknown[][] }));
vi.mock('./mixer.ts', async (importOriginal) => {
  const real = await importOriginal<typeof import('./mixer.ts')>();
  return {
    ...real,
    createMixer: (deps: Parameters<typeof real.createMixer>[0]) => {
      const mixer = real.createMixer(deps);
      const warm = mixer.warm.bind(mixer);
      return { ...mixer, warm: (slots: Parameters<typeof warm>[0]) => { warmed.calls.push([...slots].map((s) => s.key)); warm(slots); } };
    },
  };
});

const param = () => ({ value: 1, cancelScheduledValues: vi.fn(), setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn(), setTargetAtTime: vi.fn() });
let gains: GainNodeLike[];
let sources: SourceLike[];
let context: { suspend: ReturnType<typeof vi.fn>; resume: ReturnType<typeof vi.fn> };
const makeContext = vi.fn((): AudioContextLike => {
  const ctx = {
    currentTime: 0, destination: {},
    resume: vi.fn(async () => {}), suspend: vi.fn(async () => {}),
    decodeAudioData: vi.fn(async () => ({ duration: 1.5 })),
    createGain: () => { const g = { gain: param(), connect: vi.fn(), disconnect: vi.fn() }; gains.push(g); return g; },
    createMediaElementSource: () => ({ connect: vi.fn(), disconnect: vi.fn() }),
    createBufferSource: () => { const s = { buffer: null, loop: false, onended: null, connect: vi.fn(), disconnect: vi.fn(), start: vi.fn(), stop: vi.fn() }; sources.push(s); return s; },
  };
  context = ctx;
  return ctx;
});
const fetchBytes = vi.fn(async () => new ArrayBuffer(8));

const slot = (key: string, bus: 'game' | 'interface', extra: Partial<SoundSlot> = {}): SoundSlot => ({ key, src: `/${key}.mp3`, bus, caption: `${key} caption`, captionKind: 'important', ...extra });
const SLOTS = [slot('boo', 'game', { ink: 'red' }), slot('click', 'interface'), slot('build', 'game', { loop: true })];
const wrap = ({ children }: { readonly children: ReactNode }) => (
  <KayfaProvider value={{ ui: { sounds: { slots: SLOTS } } } as unknown as Kayfa}>{children}</KayfaProvider>
);
const on = (bus: 'game' | 'interface', volume = 100) => setSoundPreference({
  gameSound: bus === 'game' ? 'on' : 'off', gameVolume: bus === 'game' ? volume : 100,
  interfaceSound: bus === 'interface' ? 'on' : 'off', interfaceVolume: bus === 'interface' ? volume : 100,
  captions: 'important',
});
type Loop = ReturnType<ReturnType<typeof useSound>['loop']>;
/** Start a loop and let its sound load: the handle comes back at once, the mixer's answer a moment later. */
const loopLoaded = async (play: ReturnType<typeof useSound>, key: string, opts: { group?: string; id: string }): Promise<Loop> => {
  let h!: Loop;
  await act(async () => { h = play.loop(key, opts); for (let i = 0; i < 8; i++) await Promise.resolve(); });
  return h;
};
const gesture = (type = 'pointerdown') => act(async () => { document.dispatchEvent(new Event(type, { bubbles: true })); await Promise.resolve(); await Promise.resolve(); });

beforeEach(() => {
  gains = []; sources = []; warmed.calls.length = 0;
  makeContext.mockClear(); fetchBytes.mockClear();
  resetSound({ makeContext, fetchBytes });
  captions.reset();
});
afterEach(() => { vi.restoreAllMocks(); captions.reset(); resetSound(); });

describe('the slot index', () => {
  test('two parts using the same sounds object read its slots once between them', () => {
    let reads = 0;
    const sounds = { get slots() { reads += 1; return [{ key: 'a', src: '/a.mp3', bus: 'interface', caption: 'a', captionKind: 'incidental' }]; } };
    const W = ({ children }: { readonly children: ReactNode }) => <KayfaProvider value={{ ui: { sounds } } as unknown as Kayfa}>{children}</KayfaProvider>;
    renderHook(() => { useSound(); useSound(); }, { wrapper: W });
    renderHook(() => useSound(), { wrapper: W });
    expect(reads).toBe(1);
  });
});

describe('the page sound', () => {
  test('makes no audio context before a gesture', async () => {
    on('game');
    const { result } = renderHook(() => useSound(), { wrapper: wrap });
    await act(async () => { await result.current.play('boo'); });
    expect(makeContext).not.toHaveBeenCalled();
    expect(fetchBytes).not.toHaveBeenCalled();
  });

  test('a game sound that is skipped says its caption for CAPTION_MS and fetches nothing', async () => {
    vi.useFakeTimers();
    try {
      const { result } = renderHook(() => useSound(), { wrapper: wrap });
      await act(async () => { await result.current.play('boo'); });
      expect(fetchBytes).not.toHaveBeenCalled();
      expect(captions.lines().at(-1)).toMatchObject({ text: 'boo caption', ink: 'red', held: false });
      act(() => { vi.advanceTimersByTime(CAPTION_MS - 1); });
      expect(captions.lines().at(-1)?.text).toBe('boo caption');
      act(() => { vi.advanceTimersByTime(2); });
      expect(captions.lines()).toEqual([]);
    } finally { vi.useRealTimers(); }
  });

  test('a play with a caption says that text with the slot\'s ink, skipped on the game bus', async () => {
    vi.useFakeTimers();
    try {
      const { result } = renderHook(() => useSound(), { wrapper: wrap });
      await act(async () => { await result.current.play('boo', { caption: 'A trash can bangs' }); });
      expect(captions.lines().at(-1)).toMatchObject({ text: 'A trash can bangs', ink: 'red', held: false });
      await act(async () => { await result.current.play('boo'); });
      expect(captions.lines().at(-1)?.text, 'a play without one says the slot\'s').toBe('boo caption');
    } finally { vi.useRealTimers(); }
  });

  test('a play with a caption says that text with the slot\'s ink when it sounds', async () => {
    vi.useFakeTimers();
    try {
      on('game');
      await gesture();
      const { result } = renderHook(() => useSound(), { wrapper: wrap });
      await act(async () => { await result.current.play('boo', { caption: 'A ladder clangs' }); });
      expect(fetchBytes, 'it sounded, so it was fetched').toHaveBeenCalled();
      expect(captions.lines().at(-1)).toMatchObject({ text: 'A ladder clangs', ink: 'red' });
      await act(async () => { await result.current.play('boo'); });
      expect(captions.lines().at(-1)?.text).toBe('boo caption');
    } finally { vi.useRealTimers(); }
  });

  test('a play\'s gain reaches the voice, over the slot\'s own level', async () => {
    on('interface');
    await gesture();
    const { result } = renderHook(() => useSound(), { wrapper: wrap });
    await act(async () => { await result.current.play('click', { gain: 0.25 }); });
    const voice = gains.at(-1) as unknown as { gain: ReturnType<typeof param> };
    expect(voice.gain.linearRampToValueAtTime.mock.calls[0]![0]).toBe(0.25);
  });

  test('a play with caption null says no caption, skipped on the game bus and sounded', async () => {
    vi.useFakeTimers();
    try {
      const { result } = renderHook(() => useSound(), { wrapper: wrap });
      await act(async () => { await result.current.play('boo', { caption: null }); });
      expect(captions.lines(), 'skipped').toEqual([]);
      on('game');
      await gesture();
      await act(async () => { await result.current.play('boo', { caption: null }); });
      expect(fetchBytes, 'it sounded').toHaveBeenCalled();
      expect(captions.lines(), 'sounded').toEqual([]);
      await act(async () => { await result.current.play('boo'); });
      expect(captions.lines().at(-1)?.text, 'a play without the option says the slot\'s').toBe('boo caption');
    } finally { vi.useRealTimers(); }
  });

  test('interfaceOn and onInterfaceOn follow the interface setting of the stages and the preference', () => {
    const page = createSound({ makeContext, fetchBytes, now: () => 0 });
    const told = vi.fn();
    const stop = page.onInterfaceOn(told);
    expect(page.interfaceOn()).toBe(false);
    page.setSoundPreference({ gameSound: 'off', gameVolume: 100, interfaceSound: 'on', interfaceVolume: 100, captions: 'important' });
    expect(page.interfaceOn()).toBe(true);
    expect(told).toHaveBeenCalledTimes(1);
    page.setSoundPreference({ gameSound: 'off', gameVolume: 100, interfaceSound: 'off', interfaceVolume: 100, captions: 'important' });
    expect(page.interfaceOn()).toBe(false);
    expect(told, 'not told while off').toHaveBeenCalledTimes(1);
    const release = page.stageSound({ gameSound: 'off', interfaceSound: 'on' });
    expect(page.interfaceOn(), 'a stage that names it wins').toBe(true);
    expect(told).toHaveBeenCalledTimes(2);
    release();
    expect(page.interfaceOn()).toBe(false);
    const release2 = page.stageSound({ gameSound: 'on' });
    expect(page.interfaceOn(), 'a stage that does not name it is passed over').toBe(false);
    release2();
    stop();
    page.setSoundPreference({ gameSound: 'off', gameVolume: 100, interfaceSound: 'on', interfaceVolume: 100, captions: 'important' });
    expect(told, 'stopped').toHaveBeenCalledTimes(2);
    page.dispose();
  });

  test('an interface sound that is skipped says nothing; one that sounds says its caption for the floor, longer than its 1.5 s', async () => {
    vi.useFakeTimers();
    try {
      const { result } = renderHook(() => useSound(), { wrapper: wrap });
      await act(async () => { await result.current.play('click'); });
      expect(captions.lines()).toEqual([]);
      on('interface');
      await gesture();
      await act(async () => { await result.current.play('click'); });
      expect(captions.lines().at(-1)?.text).toBe('click caption');
      act(() => { vi.advanceTimersByTime(CAPTION_MS - 1); });
      expect(captions.lines().at(-1)?.text).toBe('click caption');
      act(() => { vi.advanceTimersByTime(2); });
      expect(captions.lines()).toEqual([]);
    } finally { vi.useRealTimers(); }
  });

  test('the first gesture unlocks once and the listeners are gone after it', async () => {
    renderHook(() => useSound(), { wrapper: wrap });
    expect(makeContext).not.toHaveBeenCalled();
    await gesture('keydown');
    await gesture('pointerdown');
    await gesture('touchend');
    expect(makeContext).toHaveBeenCalledTimes(1);
    expect(context.resume).toHaveBeenCalledTimes(1);
  });

  test('a resume that never settles does not hold the next gesture back: a pointerdown, then a click, unlocks', async () => {
    resetSound({ makeContext: () => { const c = makeContext(); c.resume = context.resume = vi.fn().mockReturnValueOnce(new Promise<void>(() => {})).mockResolvedValue(undefined); return c; }, fetchBytes });
    on('game');
    const { result } = renderHook(() => useSound(), { wrapper: wrap });
    await gesture('pointerdown');
    await gesture('click');
    expect(context.resume).toHaveBeenCalledTimes(2);
    await act(async () => { await result.current.play('boo'); });
    expect(fetchBytes).toHaveBeenCalledTimes(1);
  });

  test('a context that reads running after resume() is unlocked at once, though the promise never settles, and the listeners are gone', async () => {
    resetSound({ makeContext: () => { const c = makeContext() as AudioContextLike & { state?: string }; c.resume = context.resume = vi.fn(() => { c.state = 'running'; return new Promise<void>(() => {}); }); return c; }, fetchBytes });
    on('game');
    const { result } = renderHook(() => useSound(), { wrapper: wrap });
    await gesture('pointerdown');
    await gesture('click');
    expect(context.resume).toHaveBeenCalledTimes(1);
    await act(async () => { await result.current.play('boo'); });
    expect(fetchBytes).toHaveBeenCalledTimes(1);
  });

  test.each(['click', 'pointerup'])('a %s alone unlocks a fresh page', async (type) => {
    on('game');
    const { result } = renderHook(() => useSound(), { wrapper: wrap });
    await gesture(type);
    await act(async () => { await result.current.play('boo'); });
    expect(fetchBytes).toHaveBeenCalledTimes(1);
  });

  describe('navigator.audioSession', () => {
    const w = window as unknown as { AudioContext?: unknown };
    const nav = navigator as unknown as { audioSession?: unknown };
    let saved: unknown;
    let built = 0;
    beforeEach(() => {
      saved = w.AudioContext; built = 0;
      w.AudioContext = class { currentTime = 0; destination = {}; constructor() { built++; } resume = async () => {}; suspend = async () => {}; };
      resetSound();
    });
    afterEach(() => { w.AudioContext = saved; delete nav.audioSession; });
    const unlockOnce = async () => { on('game'); renderHook(() => useSound(), { wrapper: wrap }); await gesture('pointerdown'); };

    test('making the context sets its type to ambient where it exists', async () => {
      const session = { type: 'auto' };
      Object.defineProperty(nav, 'audioSession', { value: session, configurable: true });
      await unlockOnce();
      expect(session.type).toBe('ambient');
      expect(built).toBe(1);
    });

    test('where it is absent the context is still made', async () => {
      await unlockOnce();
      expect(built).toBe(1);
    });

    test('where setting the type throws the context is still made', async () => {
      Object.defineProperty(nav, 'audioSession', { value: { set type(_v: string) { throw new Error('no'); } }, configurable: true });
      await unlockOnce();
      expect(built).toBe(1);
    });
  });

  test('a refused resume leaves the listeners, the next gesture unlocks, and the one after does nothing', async () => {
    resetSound({ makeContext: () => { const c = makeContext(); c.resume = context.resume = vi.fn().mockRejectedValueOnce(new Error('blocked')).mockResolvedValue(undefined); return c; }, fetchBytes });
    on('game');
    const { result } = renderHook(() => useSound(), { wrapper: wrap });
    await gesture('keydown');
    await act(async () => { await result.current.play('boo'); });
    expect(fetchBytes).not.toHaveBeenCalled();
    await gesture('pointerdown');
    expect(context.resume).toHaveBeenCalledTimes(2);
    await act(async () => { await result.current.play('boo'); });
    expect(fetchBytes).toHaveBeenCalledTimes(1);
    await gesture('touchend');
    expect(context.resume).toHaveBeenCalledTimes(2);
  });

  test('a hidden tab suspends and a shown one resumes', async () => {
    renderHook(() => useSound(), { wrapper: wrap });
    await gesture();
    context.resume.mockClear();
    let hidden = true;
    vi.spyOn(document, 'hidden', 'get').mockImplementation(() => hidden);
    await act(async () => { document.dispatchEvent(new Event('visibilitychange')); await Promise.resolve(); });
    expect(context.suspend).toHaveBeenCalledTimes(1);
    hidden = false;
    await act(async () => { document.dispatchEvent(new Event('visibilitychange')); await Promise.resolve(); });
    expect(context.resume).toHaveBeenCalledTimes(1);
  });

  test('the preference reaches the buses: on at a volume sounds at that level, off is silent', async () => {
    const { result } = renderHook(() => useSound(), { wrapper: wrap });
    on('game', 50);
    await gesture();
    await act(async () => { await result.current.play('boo'); });
    expect(fetchBytes).toHaveBeenCalledTimes(1);
    expect(gains[0]!.gain.value).toBe(0.5);
    setSoundPreference({ gameSound: 'off', gameVolume: 50, interfaceSound: 'off', interfaceVolume: 100, captions: 'important' });
    expect((gains[0]!.gain.setTargetAtTime as ReturnType<typeof vi.fn>).mock.calls.at(-1)?.[0]).toBe(0);
  });

  test('play(key, { group, fadeMs, tailMs }) hands the tail to the mixer: the voice holds its level until the last tailMs of the file', async () => {
    on('game');
    const { result } = renderHook(() => useSound(), { wrapper: wrap });
    await gesture();
    await act(async () => { await result.current.play('boo', { group: 'g', fadeMs: 100, tailMs: 500 }); });
    const voice = gains[1]!.gain;
    expect(voice.setValueAtTime).toHaveBeenCalledWith(1, 1);
    expect(voice.linearRampToValueAtTime).toHaveBeenLastCalledWith(0, 1.5);
  });

  test('play(key, { group, voices }) hands the cap to the mixer: two plays of one slot with voices 2 both sound', async () => {
    on('game');
    const { result } = renderHook(() => useSound(), { wrapper: wrap });
    await gesture();
    await act(async () => { await result.current.play('boo', { group: 'g', fadeMs: 100, voices: 2 }); });
    await act(async () => { await result.current.play('boo', { group: 'g', fadeMs: 100, voices: 2 }); });
    expect(sources).toHaveLength(2);
    expect(sources.every((s) => (s.start as ReturnType<typeof vi.fn>).mock.calls.length === 1)).toBe(true);
    expect(sources.map((s) => (s.stop as ReturnType<typeof vi.fn>).mock.calls.length)).toEqual([0, 0]);
  });

  test('a loop holds its caption while the gain is above HELD_FROM and releases it below', async () => {
    const { result } = renderHook(() => useSound(), { wrapper: wrap });
    on('game');
    await gesture();
    const handle = await loopLoaded(result.current, 'build', { id: 'meter' });
    act(() => handle.setGain(HELD_FROM + 0.1));
    expect(captions.lines().at(-1)).toMatchObject({ text: 'build caption', held: true });
    act(() => handle.setGain(HELD_FROM - 0.05));
    expect(captions.lines()).toEqual([]);
    act(() => handle.setGain(0.9));
    act(() => handle.stop(0));
    expect(captions.lines()).toEqual([]);
  });

  const interfaceLoop = slot('hum', 'interface', { loop: true });
  const withSlots = (slots: SoundSlot[]) => ({ children }: { readonly children: ReactNode }) => (
    <KayfaProvider value={{ ui: { sounds: { slots } } } as unknown as Kayfa}>{children}</KayfaProvider>
  );

  test('a sounding game loop whose bus goes off releases its caption, then is captioned by gain alone', async () => {
    const { result } = renderHook(() => useSound(), { wrapper: wrap });
    on('game');
    await gesture();
    const handle = await loopLoaded(result.current, 'build', { id: 'meter' });
    act(() => handle.setGain(0.9));
    expect(captions.lines().at(-1)?.held).toBe(true);
    act(() => setSoundPreference({ gameSound: 'off', gameVolume: 100, interfaceSound: 'off', interfaceVolume: 100, captions: 'important' }));
    expect(captions.lines()).toEqual([]);
    act(() => handle.setGain(0.9));
    expect(captions.lines().at(-1)).toMatchObject({ text: 'build caption', held: true });
    act(() => handle.setGain(0));
    expect(captions.lines()).toEqual([]);
  });

  test('a sounding interface loop whose bus goes off releases its caption and holds nothing after', async () => {
    const { result } = renderHook(() => useSound(), { wrapper: withSlots([interfaceLoop]) });
    on('interface');
    await gesture();
    const handle = await loopLoaded(result.current, 'hum', { id: 'hum' });
    act(() => handle.setGain(0.9));
    expect(captions.lines().at(-1)?.held).toBe(true);
    act(() => setSoundPreference({ gameSound: 'off', gameVolume: 100, interfaceSound: 'off', interfaceVolume: 100, captions: 'important' }));
    expect(captions.lines()).toEqual([]);
    act(() => handle.setGain(0.9));
    expect(captions.lines()).toEqual([]);
  });

  test('a loop that was stopped, or replaced by its group, holds no caption after', async () => {
    const { result } = renderHook(() => useSound(), { wrapper: wrap });
    on('game');
    await gesture();
    const first = await loopLoaded(result.current, 'build', { id: 'a', group: 'g' });
    await loopLoaded(result.current, 'build', { id: 'b', group: 'g' });
    act(() => first.setGain(0.9));
    expect(captions.lines()).toEqual([]);
    const own = await loopLoaded(result.current, 'build', { id: 'c' });
    act(() => own.stop(0));
    act(() => own.setGain(0.9));
    expect(captions.lines()).toEqual([]);
  });

  test('a loop starts silent: its voice is at gain 0 until a setGain raises it', async () => {
    const { result } = renderHook(() => useSound(), { wrapper: wrap });
    on('game');
    await gesture();
    const handle = await loopLoaded(result.current, 'build', { id: 'meter' });
    expect(gains[1]!.gain.setValueAtTime).toHaveBeenCalledWith(0, 0);
    expect(gains[1]!.gain.linearRampToValueAtTime).not.toHaveBeenCalled();
    act(() => handle.setGain(0.6));
    expect(gains[1]!.gain.setTargetAtTime).toHaveBeenLastCalledWith(0.6, 0, 0.05);
  });

  test('a loop asked for before the unlock sounds at the unlock with the latest gain', async () => {
    const { result } = renderHook(() => useSound(), { wrapper: wrap });
    on('game');
    let handle!: Loop;
    await act(async () => { handle = result.current.loop('build', { id: 'meter' }); handle.setGain(0.7); for (let i = 0; i < 8; i++) await Promise.resolve(); });
    expect(makeContext).not.toHaveBeenCalled();
    expect(sources).toHaveLength(0);
    expect(captions.lines().at(-1)).toMatchObject({ text: 'build caption', held: true });
    await gesture();
    await act(async () => { for (let i = 0; i < 8; i++) await Promise.resolve(); });
    expect(sources).toHaveLength(1);
    expect(gains[1]!.gain.setTargetAtTime).toHaveBeenLastCalledWith(0.7, 0, 0.05);
    expect(captions.lines().at(-1)).toMatchObject({ text: 'build caption', held: true });
  });

  test('the handle is there at once: gains set before the sound loads apply when it does, the latest winning', async () => {
    const { result } = renderHook(() => useSound(), { wrapper: wrap });
    on('game');
    await gesture();
    let handle!: Loop;
    await act(async () => {
      handle = result.current.loop('build', { id: 'meter' });
      handle.setGain(0.9);
      handle.setGain(0.4);
      expect(captions.lines().at(-1)).toMatchObject({ text: 'build caption', held: true });
      for (let i = 0; i < 8; i++) await Promise.resolve();
    });
    expect(sources).toHaveLength(1);
    expect(gains[1]!.gain.setTargetAtTime).toHaveBeenLastCalledWith(0.4, 0, 0.05);
    expect(gains[1]!.gain.setTargetAtTime).toHaveBeenCalledTimes(1);
  });

  test('a rate and a tone set before the sound loads apply when it does, the latest winning; after stop neither is forwarded', async () => {
    const filters: { frequency: ReturnType<typeof param> }[] = [];
    const created = makeContext.getMockImplementation()!;
    makeContext.mockImplementationOnce(() => {
      const ctx = created();
      const make = ctx.createBufferSource;
      ctx.createBufferSource = () => Object.assign(make(), { playbackRate: param() });
      return Object.assign(ctx, {
        createBiquadFilter: () => { const f = { type: '', frequency: param(), Q: param(), connect: vi.fn(), disconnect: vi.fn() }; filters.push(f); return f; },
      });
    });
    resetSound({ makeContext, fetchBytes });
    const shaped = [slot('drag', 'game', { loop: true, tone: true })];
    const wrapShaped = ({ children }: { readonly children: ReactNode }) => (
      <KayfaProvider value={{ ui: { sounds: { slots: shaped } } } as unknown as Kayfa}>{children}</KayfaProvider>
    );
    const { result } = renderHook(() => useSound(), { wrapper: wrapShaped });
    on('game');
    await gesture();
    let handle!: Loop;
    await act(async () => {
      handle = result.current.loop('drag', { id: 'drag' });
      handle.setRate(1.1);
      handle.setRate(1.2);
      handle.setTone(1000);
      handle.setTone(3000);
      for (let i = 0; i < 8; i++) await Promise.resolve();
    });
    const rate = (sources[0] as unknown as { playbackRate: ReturnType<typeof param> }).playbackRate;
    expect(rate.setTargetAtTime).toHaveBeenCalledTimes(1);
    expect(rate.setTargetAtTime.mock.calls[0]![0]).toBe(1.2);
    expect(filters).toHaveLength(1);
    expect(filters[0]!.frequency.setTargetAtTime).toHaveBeenCalledTimes(1);
    expect(filters[0]!.frequency.setTargetAtTime.mock.calls[0]![0]).toBe(3000);
    act(() => { handle.setRate(0.9); handle.setTone(500); });
    expect(rate.setTargetAtTime).toHaveBeenCalledTimes(2);
    expect(filters[0]!.frequency.setTargetAtTime).toHaveBeenCalledTimes(2);
    act(() => { handle.stop(0); handle.setRate(1.3); handle.setTone(800); });
    expect(rate.setTargetAtTime).toHaveBeenCalledTimes(2);
    expect(filters[0]!.frequency.setTargetAtTime).toHaveBeenCalledTimes(2);
  });

  test('a stop before the sound loads leaves no source and no held caption', async () => {
    const { result } = renderHook(() => useSound(), { wrapper: wrap });
    on('game');
    await gesture();
    await act(async () => {
      const handle = result.current.loop('build', { id: 'meter' });
      handle.setGain(0.9);
      expect(captions.lines().at(-1)?.held).toBe(true);
      handle.stop(0);
      expect(captions.lines()).toEqual([]);
      for (let i = 0; i < 8; i++) await Promise.resolve();
      handle.setGain(0.9);
    });
    expect(sources).toHaveLength(0);
    expect(captions.lines()).toEqual([]);
  });

  test('a stop in the gap between the mixer\'s answer and its handle arriving still ends the source', async () => {
    const { result } = renderHook(() => useSound(), { wrapper: wrap });
    let handle!: Loop;
    /* The mixer asks `cancelled` once, right after the file decodes and before it starts the source; a stop that comes from another microtask after that
       (here the source's own start) is past the mixer's check and reaches the handle before the page's `.then` has run. */
    const created = makeContext.getMockImplementation()!;
    makeContext.mockImplementationOnce(() => {
      const ctx = created();
      const make = ctx.createBufferSource;
      ctx.createBufferSource = () => { const s = make(); const start = s.start; s.start = vi.fn((...a: []) => { start(...a); handle.stop(0); }); return s; };
      return ctx;
    });
    resetSound({ makeContext, fetchBytes });
    on('game');
    await gesture();
    await act(async () => { handle = result.current.loop('build', { id: 'meter' }); });
    await vi.waitFor(() => { expect(sources).toHaveLength(1); expect(sources[0]!.stop).toHaveBeenCalled(); });
    expect(captions.lines()).toEqual([]);
  });

  test('a loop skipped for a bus that is off still holds and releases its game caption by gain', async () => {
    const { result } = renderHook(() => useSound(), { wrapper: wrap });
    const handle = await loopLoaded(result.current, 'build', { id: 'meter' });
    act(() => handle.setGain(0.9));
    expect(captions.lines().at(-1)).toMatchObject({ text: 'build caption', held: true });
    act(() => handle.setGain(0));
    expect(captions.lines()).toEqual([]);
    act(() => handle.setGain(0.9));
    act(() => handle.stop(0));
    expect(captions.lines()).toEqual([]);
    expect(fetchBytes).not.toHaveBeenCalled();
  });

  const offPreference = { gameSound: 'off', gameVolume: 100, interfaceSound: 'off', interfaceVolume: 100, captions: 'important' as const } as const;
  const settle = () => act(async () => { for (let i = 0; i < 8; i++) await Promise.resolve(); });

  test('a game loop started with its bus off sounds at the kept gain once the bus is on and the page is unlocked', async () => {
    const { result } = renderHook(() => useSound(), { wrapper: wrap });
    const handle = await loopLoaded(result.current, 'build', { id: 'meter' });
    act(() => handle.setGain(0.7));
    expect(sources).toHaveLength(0);
    on('game');
    await gesture();
    await settle();
    expect(sources).toHaveLength(1);
    expect(gains[1]!.gain.setTargetAtTime).toHaveBeenLastCalledWith(0.7, 0, 0.05);
    expect(captions.lines().at(-1)).toMatchObject({ text: 'build caption', held: true });
  });

  test('a loop ended by its bus going off sounds again when the bus is back on, and an on-off-on cycle gives one source at a time', async () => {
    const { result } = renderHook(() => useSound(), { wrapper: wrap });
    on('game');
    await gesture();
    const handle = await loopLoaded(result.current, 'build', { id: 'meter' });
    act(() => handle.setGain(0.9));
    expect(sources).toHaveLength(1);
    act(() => setSoundPreference(offPreference));
    expect(sources[0]!.stop).toHaveBeenCalled();
    on('game');
    await settle();
    expect(sources).toHaveLength(2);
    on('game');
    await settle();
    expect(sources).toHaveLength(2);
    expect(gains.at(-1)!.gain.setTargetAtTime).toHaveBeenLastCalledWith(0.9, 0, 0.05);
  });

  test('a loop asked for again when the game bus is back on keeps the rate and tone set while it was off', async () => {
    const filters: { frequency: ReturnType<typeof param> }[] = [];
    const created = makeContext.getMockImplementation()!;
    makeContext.mockImplementationOnce(() => {
      const ctx = created();
      const make = ctx.createBufferSource;
      ctx.createBufferSource = () => Object.assign(make(), { playbackRate: param() });
      return Object.assign(ctx, {
        createBiquadFilter: () => { const f = { type: '', frequency: param(), Q: param(), connect: vi.fn(), disconnect: vi.fn() }; filters.push(f); return f; },
      });
    });
    resetSound({ makeContext, fetchBytes });
    const shaped = [slot('drag', 'game', { loop: true, tone: true })];
    const wrapShaped = ({ children }: { readonly children: ReactNode }) => (
      <KayfaProvider value={{ ui: { sounds: { slots: shaped } } } as unknown as Kayfa}>{children}</KayfaProvider>
    );
    const { result } = renderHook(() => useSound(), { wrapper: wrapShaped });
    on('game');
    await gesture();
    const handle = await loopLoaded(result.current, 'drag', { id: 'drag' });
    act(() => handle.setGain(0.9));
    expect(sources).toHaveLength(1);
    act(() => setSoundPreference(offPreference));
    act(() => { handle.setRate(1.3); handle.setTone(2000); });
    on('game');
    await settle();
    expect(sources).toHaveLength(2);
    const rate = (sources[1] as unknown as { playbackRate: ReturnType<typeof param> }).playbackRate;
    expect(rate.setTargetAtTime).toHaveBeenLastCalledWith(1.3, expect.anything(), expect.anything());
    expect(filters.at(-1)!.frequency.setTargetAtTime).toHaveBeenLastCalledWith(2000, expect.anything(), expect.anything());
  });

  test('a loop the mixer skips while the game bus is on is not asked for again when the bus is set on again', async () => {
    const created = makeContext.getMockImplementation()!;
    makeContext.mockImplementationOnce(() => { const c = created(); c.decodeAudioData = vi.fn(async () => { throw new Error('undecodable'); }); return c; });
    const { result } = renderHook(() => useSound(), { wrapper: wrap });
    on('game');
    await gesture();
    await loopLoaded(result.current, 'build', { id: 'meter' });
    await settle();
    expect(fetchBytes).toHaveBeenCalledTimes(1);
    on('game');
    await settle();
    expect(fetchBytes).toHaveBeenCalledTimes(1);
    expect(sources).toHaveLength(0);
  });

  test('an interface loop is not asked for again when the game bus is set on', async () => {
    const { result } = renderHook(() => useSound(), { wrapper: withSlots([interfaceLoop]) });
    const handle = await loopLoaded(result.current, 'hum', { id: 'hum' });
    act(() => handle.setGain(0.9));
    expect(fetchBytes).not.toHaveBeenCalled();
    setSoundPreference({ gameSound: 'on', gameVolume: 100, interfaceSound: 'on', interfaceVolume: 100, captions: 'important' });
    await gesture();
    await settle();
    expect(fetchBytes).not.toHaveBeenCalled();
    expect(sources).toHaveLength(0);
  });

  test('a loop stopped while its bus was off is not started when the bus comes back on', async () => {
    const { result } = renderHook(() => useSound(), { wrapper: wrap });
    const handle = await loopLoaded(result.current, 'build', { id: 'meter' });
    act(() => handle.setGain(0.7));
    act(() => handle.stop(0));
    on('game');
    await gesture();
    await settle();
    expect(sources).toHaveLength(0);
  });

  describe('caption kinds and the floor', () => {
    const KSLOTS = [slot('imp', 'game', { captionKind: 'important' }), slot('inc', 'game', { captionKind: 'incidental' }), slot('ui', 'interface', { captionKind: 'incidental' })];
    const kwrap = ({ children }: { readonly children: ReactNode }) => (
      <KayfaProvider value={{ ui: { sounds: { slots: KSLOTS } } } as unknown as Kayfa}>{children}</KayfaProvider>
    );
    const pref = (level: 'off' | 'important' | 'all', game: 'on' | 'off' = 'off', iface: 'on' | 'off' = 'off') => setSoundPreference({
      gameSound: game, gameVolume: 80, interfaceSound: iface, interfaceVolume: 80, captions: level,
    });
    const texts = () => captions.lines().map((l) => l.text);

    test('the preference sets the level; a stage does not', () => {
      pref('all');
      expect(captions.level()).toBe('all');
      pref('off');
      expect(captions.level()).toBe('off');
      const page = createSound({ makeContext, fetchBytes });
      pref('all');
      const release = page.stageSound({ gameSound: 'on' });
      expect(captions.level()).toBe('all');
      release();
    });

    test('a play\'s kind is the slot\'s unless the play overrides it', async () => {
      pref('important');
      const { result } = renderHook(() => useSound(), { wrapper: kwrap });
      await act(async () => { await result.current.play('inc'); });
      expect(texts()).toEqual([]);
      await act(async () => { await result.current.play('inc', { captionKind: 'important' }); });
      expect(texts()).toEqual(['inc caption']);
      captions.reset();
      await act(async () => { await result.current.play('imp'); });
      expect(texts()).toEqual(['imp caption']);
      captions.reset();
      pref('all');
      await act(async () => { await result.current.play('inc'); });
      expect(texts()).toEqual(['inc caption']);
    });

    test('a sounded 1.5 s sound\'s caption lasts CAPTION_MS', async () => {
      vi.useFakeTimers();
      try {
        pref('all', 'on', 'on');
        await gesture();
        const { result } = renderHook(() => useSound(), { wrapper: kwrap });
        await act(async () => { await result.current.play('imp'); });
        expect(texts()).toEqual(['imp caption']);
        act(() => { vi.advanceTimersByTime(CAPTION_MS - 1); });
        expect(texts()).toEqual(['imp caption']);
        act(() => { vi.advanceTimersByTime(2); });
        expect(texts()).toEqual([]);
        await act(async () => { await result.current.play('ui'); });
        act(() => { vi.advanceTimersByTime(CAPTION_MS - 1); });
        expect(texts()).toEqual(['ui caption']);
        act(() => { vi.advanceTimersByTime(2); });
        expect(texts()).toEqual([]);
      } finally { vi.useRealTimers(); }
    });

    test('loop, caption and holdCaption use the slot\'s kind', async () => {
      pref('important');
      const { result } = renderHook(() => useSound(), { wrapper: kwrap });
      act(() => { result.current.caption('inc'); result.current.holdCaption('inc', 'h'); });
      expect(texts()).toEqual([]);
      act(() => { result.current.caption('imp'); });
      expect(texts()).toEqual(['imp caption']);
      act(() => { pref('all'); });
      expect(texts().sort()).toEqual(['imp caption', 'inc caption']);
      act(() => { result.current.releaseCaption('h'); });
      expect(texts()).toEqual(['imp caption']);
    });

    test('a stage leaves the level at off', () => {
      pref('off');
      const release = createSound({ makeContext, fetchBytes }).stageSound({ gameSound: 'on' });
      expect(captions.level()).toBe('off');
      release();
    });
  });

  describe('element', () => {
    const video = () => ({ muted: true });
    const words = { text: 'clip caption', ink: 'red', kind: 'important' } as const;

    test('holds its caption under id at a gain of 0.5, releases it at 0.1 and at stop', async () => {
      const { result } = renderHook(() => useSound(), { wrapper: wrap });
      on('game');
      await gesture();
      const el = video();
      let handle!: Loop;
      await act(async () => { handle = result.current.element(el, { id: 'clip', caption: words }); await Promise.resolve(); });
      expect(el.muted).toBe(false);
      act(() => handle.setGain(0.5));
      expect(captions.lines().at(-1)).toMatchObject({ text: 'clip caption', held: true });
      act(() => handle.setGain(0.1));
      expect(captions.lines()).toEqual([]);
      act(() => handle.setGain(0.5));
      expect(captions.lines().at(-1)).toMatchObject({ held: true });
      act(() => handle.stop(0));
      expect(captions.lines()).toEqual([]);
      act(() => handle.setGain(0.9));
      expect(captions.lines()).toEqual([]);
    });

    test('with the game bus off, the caption is still held by gain, and the element stays attached', async () => {
      const { result } = renderHook(() => useSound(), { wrapper: wrap });
      on('interface'); // the game bus off, said rather than left to the default
      await gesture();
      const el = video();
      let handle!: Loop;
      await act(async () => { handle = result.current.element(el, { id: 'clip', caption: words }); await Promise.resolve(); });
      expect(el.muted).toBe(false);
      act(() => handle.setGain(0.9));
      expect(captions.lines().at(-1)).toMatchObject({ text: 'clip caption', held: true });
      act(() => handle.setGain(0));
      expect(captions.lines()).toEqual([]);
      expect(el.muted).toBe(false);
      act(() => handle.stop(0));
    });
  });

  test('a skipped interface loop holds no caption', async () => {
    const { result } = renderHook(() => useSound(), { wrapper: withSlots([interfaceLoop]) });
    const handle = await loopLoaded(result.current, 'hum', { id: 'hum' });
    act(() => handle.setGain(0.9));
    expect(captions.lines()).toEqual([]);
  });

  test('a legacy context that decodes only through callbacks still sounds', async () => {
    resetSound({ makeContext: () => { const c = makeContext(); c.decodeAudioData = ((_b: ArrayBuffer, ok?: (b: { duration: number }) => void) => { ok?.({ duration: 1.5 }); }) as never; return c; }, fetchBytes });
    const { result } = renderHook(() => useSound(), { wrapper: wrap });
    on('game');
    await gesture();
    let played: { lengthMs: number } | null = null;
    await act(async () => { played = await result.current.play('boo'); });
    expect(played).toEqual({ lengthMs: 1500 });
  });

  test('useSound adds the page listeners in an effect, not while rendering', () => {
    const add = vi.spyOn(document, 'addEventListener');
    const { result } = renderHook(() => { const r = useSound(); return r; }, { wrapper: wrap });
    expect(result.current).toBeDefined();
    expect(add.mock.calls.some(([t]) => t === 'pointerdown')).toBe(true);
  });

  test('caption(key) says a slot\'s caption without playing it', () => {
    const { result } = renderHook(() => useSound(), { wrapper: wrap });
    act(() => result.current.caption('boo'));
    expect(captions.lines().at(-1)?.text).toBe('boo caption');
    expect(fetchBytes).not.toHaveBeenCalled();
  });

  test('holdCaption(key, id) holds a slot words and ink without playing it, and releaseCaption(id) releases it', () => {
    const { result } = renderHook(() => useSound(), { wrapper: wrap });
    act(() => result.current.holdCaption('boo', 'h1'));
    expect(captions.lines().map((l) => ({ text: l.text, ink: l.ink, held: l.held }))).toEqual([{ text: 'boo caption', ink: 'red', held: true }]);
    expect(fetchBytes).not.toHaveBeenCalled();
    act(() => result.current.caption('boo'));
    expect(captions.lines()).toHaveLength(1);
    act(() => result.current.releaseCaption('h1'));
    expect(captions.lines()).toEqual([]);
  });

  test('an unknown key throws in development', () => {
    expect(import.meta.env.DEV).toBe(true);
    const { result } = renderHook(() => useSound(), { wrapper: wrap });
    expect(() => result.current.play('nope')).toThrow(/nope/);
    expect(() => result.current.loop('nope', { id: 'x' })).toThrow(/nope/);
    expect(() => result.current.caption('nope')).toThrow(/nope/);
    expect(() => result.current.holdCaption('nope', 'x')).toThrow(/nope/);
  });

  test('an unknown key does nothing in production', async () => {
    vi.stubEnv('DEV', false);
    try {
      const { result } = renderHook(() => useSound(), { wrapper: wrap });
      expect(await result.current.play('nope')).toBeNull();
      expect(() => result.current.holdCaption('nope', 'x')).not.toThrow();
      expect(() => result.current.releaseCaption('x')).not.toThrow();
      expect(captions.lines()).toEqual([]);
    } finally { vi.unstubAllEnvs(); }
  });
});

describe('the page warms the sounds a screen names', () => {
  const warmSlots = [slot('a', 'game'), slot('b', 'game'), slot('c', 'game')];
  const warmWrap = withWarmSlots(warmSlots);
  function withWarmSlots(slots: SoundSlot[]) {
    return ({ children }: { readonly children: ReactNode }) => (
      <KayfaProvider value={{ ui: { sounds: { slots } } } as unknown as Kayfa}>{children}</KayfaProvider>
    );
  }

  test('useWarmSounds fetches the named sounds and no others, and makes no context before a gesture', () => {
    on('game');
    renderHook(() => useWarmSounds(['a', 'b']), { wrapper: warmWrap });
    expect(fetchBytes.mock.calls.map((c) => (c as unknown[])[0]).sort()).toEqual(['/a.mp3', '/b.mp3']);
    expect(makeContext).not.toHaveBeenCalled();
  });

  test('an unknown key is skipped and does not throw in development', () => {
    expect(import.meta.env.DEV).toBe(true);
    on('game');
    expect(() => renderHook(() => useWarmSounds(['a', 'nope']), { wrapper: warmWrap })).not.toThrow();
    expect(fetchBytes.mock.calls.map((c) => (c as unknown[])[0])).toEqual(['/a.mp3']);
  });

  test('rendering again with an equal but new array (and a new ui.sounds) does not warm again', () => {
    on('game');
    const { rerender } = renderHook(({ keys }: { keys: string[] }) => useWarmSounds(keys), { wrapper: warmWrap, initialProps: { keys: ['a', 'b'] } });
    expect(fetchBytes).toHaveBeenCalledTimes(2);
    expect(warmed.calls).toHaveLength(1);
    rerender({ keys: ['a', 'b'] });
    expect(fetchBytes).toHaveBeenCalledTimes(2);
    expect(warmed.calls).toHaveLength(1);
  });

  test('a changed key list warms the new keys', () => {
    on('game');
    const { rerender } = renderHook(({ keys }: { keys: string[] }) => useWarmSounds(keys), { wrapper: warmWrap, initialProps: { keys: ['a'] } });
    rerender({ keys: ['a', 'c'] });
    expect(warmed.calls).toEqual([['a'], ['a', 'c']]);
    expect(fetchBytes.mock.calls.map((c) => (c as unknown[])[0]).sort()).toEqual(['/a.mp3', '/c.mp3']);
  });

  test('a play the mixer answers late says the game caption for CAPTION_MS', async () => {
    vi.useFakeTimers();
    try {
      let t = 0;
      resetSound({ makeContext, fetchBytes, now: () => (t += 1000) });
      on('game');
      const { result } = renderHook(() => useSound(), { wrapper: wrap });
      await gesture();
      let played: { lengthMs: number } | null = { lengthMs: 0 };
      await act(async () => { played = await result.current.play('boo', { lateMs: 10 }); });
      expect(played).toBeNull();
      expect(captions.lines().at(-1)).toMatchObject({ text: 'boo caption', held: false });
      act(() => { vi.advanceTimersByTime(CAPTION_MS - 1); });
      expect(captions.lines().at(-1)?.text).toBe('boo caption');
      act(() => { vi.advanceTimersByTime(2); });
      expect(captions.lines()).toEqual([]);
    } finally { vi.useRealTimers(); }
  });

  test('the same play with no lateMs sounds', async () => {
    let t = 0;
    resetSound({ makeContext, fetchBytes, now: () => (t += 1000) });
    on('game');
    const { result } = renderHook(() => useSound(), { wrapper: wrap });
    await gesture();
    let played: { lengthMs: number } | null = null;
    await act(async () => { played = await result.current.play('boo'); });
    expect(played).not.toBeNull();
  });

  test('a late play on the interface bus says no caption', async () => {
    let t = 0;
    resetSound({ makeContext, fetchBytes, now: () => (t += 1000) });
    on('interface');
    const { result } = renderHook(() => useSound(), { wrapper: wrap });
    await gesture();
    let played: { lengthMs: number } | null = { lengthMs: 0 };
    await act(async () => { played = await result.current.play('click', { lateMs: 10 }); });
    expect(played).toBeNull();
    expect(captions.lines()).toEqual([]);
  });

  test('no keys, or an empty list, warms nothing', () => {
    on('game');
    renderHook(() => useWarmSounds(undefined), { wrapper: warmWrap });
    renderHook(() => useWarmSounds([]), { wrapper: warmWrap });
    expect(warmed.calls).toEqual([]);
    expect(fetchBytes).not.toHaveBeenCalled();
  });
});

describe('the front door stages the game bus over the account\'s preference', () => {
  const pref = (gameSound: 'off' | 'on', gameVolume = 80) => ({ gameSound, gameVolume, interfaceSound: 'on' as const, interfaceVolume: 40, captions: 'important' as const });
  /** The last setting each bus was given. */
  const watch = () => {
    const sound = createSound({ makeContext, fetchBytes });
    const spy = vi.spyOn(sound.mixer, 'setBus');
    const last = (bus: 'game' | 'interface') => spy.mock.calls.filter((c) => c[0] === bus).at(-1)?.[1];
    return { sound, last };
  };

  test('a stage turns the game bus on, a later preference with it off leaves it on, and the release turns it off', () => {
    const { sound, last } = watch();
    sound.setSoundPreference(pref('off'));
    expect(last('game')?.on).toBe(false);
    const release = sound.stageSound({ gameSound: 'on' });
    expect(last('game')?.on).toBe(true);
    sound.setSoundPreference(pref('off'));
    expect(last('game')?.on).toBe(true);
    release();
    expect(last('game')?.on).toBe(false);
    sound.dispose();
  });

  test('stage, release, then a preference with the game on: it is on', () => {
    const { sound, last } = watch();
    const release = sound.stageSound({ gameSound: 'on' });
    release();
    sound.setSoundPreference(pref('on'));
    expect(last('game')?.on).toBe(true);
    sound.dispose();
  });

  test('a release called twice, or after a newer stage, releases only its own; the newest stage held wins', () => {
    const { sound, last } = watch();
    sound.setSoundPreference(pref('off'));
    const first = sound.stageSound({ gameSound: 'on' });
    const second = sound.stageSound({ gameSound: 'off' });
    expect(last('game')?.on).toBe(false);
    first();
    first();
    expect(last('game')?.on).toBe(false);
    second();
    expect(last('game')?.on).toBe(false);
    const third = sound.stageSound({ gameSound: 'on' });
    const fourth = sound.stageSound({ gameSound: 'off' });
    third();
    expect(last('game')?.on).toBe(false);
    fourth();
    expect(last('game')?.on).toBe(false);
    const fifth = sound.stageSound({ gameSound: 'on' });
    expect(last('game')?.on).toBe(true);
    fifth();
    sound.dispose();
  });

  test('a release with no preference ever told puts the game bus back to the mixer\'s default, off', () => {
    const { sound, last } = watch();
    const release = sound.stageSound({ gameSound: 'on' });
    expect(last('game')?.on).toBe(true);
    release();
    expect(last('game')).toEqual({ on: false, volume: 100 });
    sound.dispose();
  });

  test('stage, release, stage (a StrictMode double effect): held after the second, back to the preference after its release', () => {
    const { sound, last } = watch();
    sound.setSoundPreference(pref('off'));
    sound.stageSound({ gameSound: 'on' })();
    const release = sound.stageSound({ gameSound: 'on' });
    expect(last('game')?.on).toBe(true);
    release();
    expect(last('game')?.on).toBe(false);
    sound.dispose();
  });

  test('while staged the volume is the last preference\'s, and the interface bus follows the preference alone', () => {
    const { sound, last } = watch();
    sound.setSoundPreference(pref('off', 30));
    const release = sound.stageSound({ gameSound: 'on' });
    expect(last('game')).toEqual({ on: true, volume: 30 });
    sound.setSoundPreference({ gameSound: 'off', gameVolume: 65, interfaceSound: 'off', interfaceVolume: 10, captions: 'important' });
    expect(last('game')).toEqual({ on: true, volume: 65 });
    expect(last('interface')).toEqual({ on: false, volume: 10 });
    release();
    expect(last('game')).toEqual({ on: false, volume: 65 });
    expect(last('interface')).toEqual({ on: false, volume: 10 });
    sound.dispose();
  });
});

describe('a stage may hold the interface bus too', () => {
  const pref = (interfaceSound: 'off' | 'on', interfaceVolume = 40) => ({ gameSound: 'off' as const, gameVolume: 80, interfaceSound, interfaceVolume, captions: 'important' as const });
  const watch = () => {
    const sound = createSound({ makeContext, fetchBytes });
    const spy = vi.spyOn(sound.mixer, 'setBus');
    const last = (bus: 'game' | 'interface') => spy.mock.calls.filter((c) => c[0] === bus).at(-1)?.[1];
    return { sound, last };
  };

  test('a stage naming the interface holds it over the preference, at the preference\'s volume, and the release puts it back', () => {
    const { sound, last } = watch();
    sound.setSoundPreference(pref('off', 40));
    const release = sound.stageSound({ gameSound: 'on', interfaceSound: 'on' });
    expect(last('interface')).toEqual({ on: true, volume: 40 });
    release();
    expect(last('interface')).toEqual({ on: false, volume: 40 });
    sound.dispose();
  });

  test('a stage that does not name the interface leaves the preference\'s, and the newest stage that names it wins', () => {
    const { sound, last } = watch();
    sound.setSoundPreference(pref('on', 40));
    sound.stageSound({ gameSound: 'on', interfaceSound: 'off' });
    sound.stageSound({ gameSound: 'on' });
    expect(last('interface')).toEqual({ on: false, volume: 40 });
    sound.stageSound({ gameSound: 'on', interfaceSound: 'on' });
    expect(last('interface')).toEqual({ on: true, volume: 40 });
    sound.dispose();
  });

  test('releasing the newest stage that names the interface hands the bus back to the older stage that names it', () => {
    const { sound, last } = watch();
    sound.setSoundPreference(pref('off', 40));
    sound.stageSound({ gameSound: 'on', interfaceSound: 'on' });
    const newer = sound.stageSound({ gameSound: 'on', interfaceSound: 'off' });
    expect(last('interface')).toEqual({ on: false, volume: 40 });
    newer();
    expect(last('interface')).toEqual({ on: true, volume: 40 });
    sound.dispose();
  });

  test('with no preference told, a stage naming the interface on holds it on at full volume, and any other leaves it off at full volume', () => {
    const { sound, last } = watch();
    const release = sound.stageSound({ gameSound: 'on', interfaceSound: 'on' });
    expect(last('interface')).toEqual({ on: true, volume: 100 });
    release();
    expect(last('interface')).toEqual({ on: false, volume: 100 });
    sound.stageSound({ gameSound: 'on' });
    expect(last('interface')).toEqual({ on: false, volume: 100 });
    sound.dispose();
  });

  test('the page says whether it is unlocked, and tells onUnlock listeners at the first unlock', async () => {
    const { sound } = watch();
    const fn = vi.fn();
    sound.onUnlock(fn);
    sound.arm();
    expect(sound.unlocked()).toBe(false);
    await gesture();
    expect(sound.unlocked()).toBe(true);
    expect(fn).toHaveBeenCalledTimes(1);
    sound.dispose();
  });
});

describe('useSoundUnlocked', () => {
  test('a screen that only reads it arms the page: it reads false, and true after the first gesture', async () => {
    const { result, unmount } = renderHook(() => useSoundUnlocked());
    expect(result.current).toBe(false);
    await gesture();
    expect(result.current).toBe(true);
    unmount();
  });

  test('a screen unmounted before the unlock is not told of it', async () => {
    const { result, unmount } = renderHook(() => useSoundUnlocked());
    unmount();
    await gesture();
    expect(result.current).toBe(false);
  });

  test('the server reads false', () => {
    function Probe() { return <>{String(useSoundUnlocked())}</>; }
    expect(renderToString(<Probe />)).toBe('false');
  });
});

describe('the visitor\'s sound, held on every signed-out page', () => {
  const visitorPrefs = () => setSoundPreference({ gameSound: 'off', gameVolume: 100, interfaceSound: 'off', interfaceVolume: 100, captions: 'important' });
  const playClick = async (play: ReturnType<typeof useSound>) => {
    let r: Awaited<ReturnType<typeof play.play>> = null;
    await act(async () => { r = await play.play('click'); });
    return r;
  };

  test('a held visitor stage turns the interface bus on over a signed-out preference, a mute turns it off, and its release hands it back', async () => {
    visitorPrefs();
    const { result, rerender, unmount } = renderHook(({ held }) => ({ play: useSound(), visitor: useVisitorSound(), _: useVisitorStage(held) }), { wrapper: wrap, initialProps: { held: true } });
    await gesture();
    expect(await playClick(result.current.play), 'held and wanted: an interface play sounds').not.toBeNull();
    act(() => { result.current.visitor.set(false); });
    expect(result.current.visitor.wanted).toBe(false);
    expect(await playClick(result.current.play), 'muted: nothing sounds').toBeNull();
    act(() => { result.current.visitor.set(true); });
    rerender({ held: false });
    expect(await playClick(result.current.play), 'not held: the preference\'s off').toBeNull();
    unmount();
  });

  test('the switch is one for the page: a mute set through one hook is what another reads, and outlives both', () => {
    const a = renderHook(() => useVisitorSound());
    const b = renderHook(() => useVisitorSound());
    expect(a.result.current.wanted).toBe(true);
    act(() => { a.result.current.set(false); });
    expect(b.result.current.wanted).toBe(false);
    a.unmount(); b.unmount();
    expect(renderHook(() => useVisitorSound()).result.current.wanted).toBe(false);
  });

  test('the server reads the switch on, as a fresh page starts it', () => {
    function Probe() { return <>{String(useVisitorSound().wanted)}</>; }
    expect(renderToString(<Probe />)).toBe('true');
  });

  test('resetSound puts the switch back on', () => {
    const { result } = renderHook(() => useVisitorSound());
    act(() => { result.current.set(false); });
    act(() => { resetSound({ makeContext, fetchBytes }); });
    expect(renderHook(() => useVisitorSound()).result.current.wanted).toBe(true);
  });
});
