/**
 * The cue player: a cue the instance names plays its slot through the mixer with the cue's group, voices, fade and lateness, says the
 * slot's caption only where the cue is captioned, does nothing (and does not throw) where the instance names nothing, and is the same
 * function on every render; the warm fetches every key the map names for its cues only while the interface bus is on, and when it turns on.
 */
import { act, renderHook } from '@testing-library/react';
import { StrictMode, type ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { KayfaProvider, type Kayfa } from '../context.tsx';
import { captions } from '../audio/captions.ts';
import { resetSound, setSoundPreference } from '../audio/sound.ts';
import type { SoundSlot } from '../audio/types.ts';
import type { MixerDeps } from '../audio/mixer.ts';
import { FILL_CUES } from './cues.ts';
import { useCue, useFill, useWarmCues } from './useCue.ts';

/** Every `play` and `warm` the page's mixer is asked for. */
const seen = vi.hoisted(() => ({ plays: [] as { key: string; opts: unknown }[], warms: [] as string[][] }));
vi.mock('../audio/mixer.ts', async (importOriginal) => {
  const real = await importOriginal<typeof import('../audio/mixer.ts')>();
  return {
    ...real,
    createMixer: (deps: Parameters<typeof real.createMixer>[0]) => {
      const mixer = real.createMixer(deps);
      const play = mixer.play.bind(mixer);
      const warm = mixer.warm.bind(mixer);
      return {
        ...mixer,
        play: (slot: Parameters<typeof play>[0], opts: Parameters<typeof play>[1]) => { seen.plays.push({ key: slot.key, opts }); return play(slot, opts); },
        warm: (slots: Parameters<typeof warm>[0]) => { seen.warms.push([...slots].map((s) => s.key)); warm(slots); },
      };
    },
  };
});

const param = () => ({ value: 1, cancelScheduledValues: vi.fn(), setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn(), setTargetAtTime: vi.fn() });
const makeContext = vi.fn((): ReturnType<MixerDeps['makeContext']> => ({
  currentTime: 0, destination: {},
  resume: vi.fn(async () => {}), suspend: vi.fn(async () => {}),
  decodeAudioData: vi.fn(async () => ({ duration: 1.5 })),
  createGain: () => ({ gain: param(), connect: vi.fn(), disconnect: vi.fn() }),
  createMediaElementSource: () => ({ connect: vi.fn(), disconnect: vi.fn() }),
  createBufferSource: () => ({ buffer: null, loop: false, onended: null, connect: vi.fn(), disconnect: vi.fn(), start: vi.fn(), stop: vi.fn() }),
}));
const fetchBytes = vi.fn(async (_src: string) => new ArrayBuffer(8));

const slot = (key: string): SoundSlot => ({ key, src: `/${key}.mp3`, bus: 'interface', caption: `${key} caption`, captionKind: 'incidental' });
const SLOTS = ['land', 'land-q', 'press', 'other', 'tick0', 'tick2', 'set'].map(slot);
const FILLS = { 'fill.text:0': 'tick0', 'fill.text:2': 'tick2', 'fill.set': 'set' } as const;
const CUES = { 'react.land': 'land', 'react.land:sharp': 'land-q', 'react.press': 'press', 'toast': 'ghost' } as const;
const wrap = (cues: Readonly<Record<string, string>> | undefined) => ({ children }: { readonly children: ReactNode }) => (
  <KayfaProvider value={{ ui: { sounds: { slots: SLOTS }, ...(cues ? { glassSounds: { cues } } : {}) } } as unknown as Kayfa}>{children}</KayfaProvider>
);
const pref = (iface: 'on' | 'off') => setSoundPreference({ gameSound: 'off', gameVolume: 100, interfaceSound: iface, interfaceVolume: 100, captions: 'all' });
const fetched = () => fetchBytes.mock.calls.map((c) => c[0]).sort();

beforeEach(() => {
  seen.plays.length = 0; seen.warms.length = 0;
  makeContext.mockClear(); fetchBytes.mockClear();
  resetSound({ makeContext, fetchBytes, now: () => 0 });
  captions.reset();
});
afterEach(() => { vi.restoreAllMocks(); captions.reset(); resetSound(); });

describe('useCue', () => {
  test('a captioned cue says its slot\'s caption at the All level, and an uncaptioned one says none', async () => {
    pref('on');
    await act(async () => { document.dispatchEvent(new Event('pointerdown', { bubbles: true })); await Promise.resolve(); await Promise.resolve(); });
    const { result } = renderHook(() => useCue(), { wrapper: wrap(CUES) });
    const settle = async () => { for (let i = 0; i < 10; i++) await Promise.resolve(); };
    await act(async () => { result.current('react.press'); await settle(); });
    expect(fetchBytes, 'it sounded').toHaveBeenCalledWith('/press.mp3');
    expect(captions.lines(), 'a hand cue is uncaptioned').toEqual([]);
    await act(async () => { result.current('react.land'); await settle(); });
    expect(captions.lines().at(-1)?.text).toBe('land caption');
  });

  test('the group, voices, fade and lateness of the cue reach the mixer', async () => {
    const { result } = renderHook(() => useCue(), { wrapper: wrap(CUES) });
    await act(async () => { result.current('react.press'); result.current('react.land'); await Promise.resolve(); });
    expect(seen.plays).toEqual([
      { key: 'press', opts: expect.objectContaining({ group: 'glass.hand', voices: 1, fadeMs: 40, lateMs: 120 }) },
      { key: 'land', opts: expect.objectContaining({ group: 'glass.event', voices: 4, fadeMs: 0, lateMs: 250 }) },
    ]);
  });

  test('a variant reaches the cue table: the named variant plays its own key', async () => {
    const { result } = renderHook(() => useCue(), { wrapper: wrap(CUES) });
    await act(async () => { result.current('react.land', { quadrant: 'sharp' }); await Promise.resolve(); });
    expect(seen.plays.map((p) => p.key)).toEqual(['land-q']);
  });

  test('a cue the instance names nothing for is silent and does not throw, with no glassSounds at all too', async () => {
    expect(import.meta.env.DEV).toBe(true);
    for (const cues of [CUES, undefined]) {
      const { result } = renderHook(() => useCue(), { wrapper: wrap(cues) });
      await act(async () => { expect(() => result.current('btn.quiet')).not.toThrow(); await Promise.resolve(); });
    }
    expect(seen.plays).toEqual([]);
  });

  test('a named key with no slot throws in development, as useSound does', () => {
    const { result } = renderHook(() => useCue(), { wrapper: wrap(CUES) });
    expect(() => result.current('toast')).toThrow(/ghost/);
  });

  test('the function is the same across renders', () => {
    const { result, rerender } = renderHook(() => useCue(), { wrapper: wrap(CUES) });
    const first = result.current;
    rerender();
    expect(result.current).toBe(first);
  });

  test('a new glassSounds map is read by the same function at its next call', async () => {
    let cues: Readonly<Record<string, string>> = {};
    const Wrap = ({ children }: { readonly children: ReactNode }) => (
      <KayfaProvider value={{ ui: { sounds: { slots: SLOTS }, glassSounds: { cues } } } as unknown as Kayfa}>{children}</KayfaProvider>
    );
    const { result, rerender } = renderHook(() => useCue(), { wrapper: Wrap });
    const first = result.current;
    cues = { 'react.press': 'press' };
    rerender();
    await act(async () => { first('react.press'); await Promise.resolve(); });
    expect(seen.plays.map((p) => p.key)).toEqual(['press']);
  });
});

describe('useWarmCues', () => {
  test('with the interface bus off it fetches nothing, and turning it on warms every key the map names for those cues, variants included', () => {
    pref('off');
    renderHook(() => useWarmCues(['react.land']), { wrapper: wrap(CUES) });
    expect(fetchBytes).not.toHaveBeenCalled();
    act(() => pref('on'));
    expect(fetched()).toEqual(['/land-q.mp3', '/land.mp3']);
    expect(fetched(), 'not the cues it was not asked for').not.toContain('/press.mp3');
  });

  test('with the interface bus on already it warms at once, and makes no context', () => {
    pref('on');
    renderHook(() => useWarmCues(['react.land', 'react.press']), { wrapper: wrap(CUES) });
    expect(fetched()).toEqual(['/land-q.mp3', '/land.mp3', '/press.mp3']);
    expect(makeContext).not.toHaveBeenCalled();
  });

  test('with the bus off the mixer is not even asked to warm', () => {
    pref('off');
    renderHook(() => useWarmCues(['react.land']), { wrapper: wrap(CUES) });
    expect(seen.warms).toEqual([]);
  });

  test('a map that names nothing, or a key with no slot, warms nothing and does not throw', () => {
    pref('on');
    expect(() => renderHook(() => useWarmCues(['react.land', 'toast']), { wrapper: wrap(undefined) })).not.toThrow();
    expect(() => renderHook(() => useWarmCues(['toast']), { wrapper: wrap(CUES) })).not.toThrow();
    expect(fetchBytes).not.toHaveBeenCalled();
  });

  test('a hook unmounted with the bus off leaves nothing subscribed: turning the bus on afterward fetches nothing', () => {
    pref('off');
    const { unmount } = renderHook(() => useWarmCues(['react.land']), { wrapper: wrap(CUES) });
    unmount();
    act(() => pref('on'));
    expect(fetchBytes).not.toHaveBeenCalled();
  });

  test('two rows asking for the same cue, under StrictMode too, fetch each file once', () => {
    pref('on');
    const Strict = ({ children }: { readonly children: ReactNode }) => <StrictMode>{wrap(CUES)({ children })}</StrictMode>;
    renderHook(() => { useWarmCues(['react.land']); useWarmCues(['react.land']); }, { wrapper: Strict });
    renderHook(() => useWarmCues(['react.land']), { wrapper: wrap(CUES) });
    act(() => pref('on'));
    expect(fetched()).toEqual(['/land-q.mp3', '/land.mp3']);
  });

  test('outside a KayfaProvider it renders, fetches nothing and does not throw, with the bus on', () => {
    pref('on');
    expect(() => renderHook(() => useWarmCues(['react.land']))).not.toThrow();
    expect(fetchBytes).not.toHaveBeenCalled();
  });
});

describe('useFill', () => {
  const fill = (kind: 'text' | 'set' | 'count', step: number, level: number) => ({ entrant: 0, at: 0, kind, level, step });

  test('a fill plays its stepped key in the fill\'s voice at its level, and says no caption', async () => {
    pref('on');
    await act(async () => { document.dispatchEvent(new Event('pointerdown', { bubbles: true })); await Promise.resolve(); await Promise.resolve(); });
    const { result } = renderHook(() => useFill(), { wrapper: wrap(FILLS) });
    await act(async () => { result.current(fill('text', 3, 0.4)); result.current(fill('set', 0, 1)); for (let i = 0; i < 10; i++) await Promise.resolve(); });
    expect(seen.plays).toEqual([
      { key: 'tick2', opts: { group: 'glass.fill', voices: 3, fadeMs: 0, lateMs: 60, gain: 0.4, caption: null } },
      { key: 'set', opts: { group: 'glass.fill', voices: 3, fadeMs: 0, lateMs: 60, gain: 1, caption: null } },
    ]);
    expect(captions.lines()).toEqual([]);
  });

  test('a fill the map names nothing for is silent, with no glassSounds at all too', async () => {
    for (const cues of [FILLS, undefined]) {
      const { result } = renderHook(() => useFill(), { wrapper: wrap(cues) });
      await act(async () => { expect(() => result.current(fill('count', 2, 1))).not.toThrow(); await Promise.resolve(); });
    }
    expect(seen.plays).toEqual([]);
  });

  test('the function is the same across renders, and reads a later map at its next call', async () => {
    let cues: Readonly<Record<string, string>> = {};
    const Wrap = ({ children }: { readonly children: ReactNode }) => (
      <KayfaProvider value={{ ui: { sounds: { slots: SLOTS }, glassSounds: { cues } } } as unknown as Kayfa}>{children}</KayfaProvider>
    );
    const { result, rerender } = renderHook(() => useFill(), { wrapper: Wrap });
    const first = result.current;
    cues = FILLS;
    rerender();
    expect(result.current).toBe(first);
    await act(async () => { first(fill('text', 0, 1)); await Promise.resolve(); });
    expect(seen.plays.map((p) => p.key)).toEqual(['tick0']);
  });
});

describe('useWarmCues with the fill\'s cues', () => {
  test('warms the files the map names for the fill cues beside the pane\'s, and no other', () => {
    pref('on');
    renderHook(() => useWarmCues(['pane.screen', ...FILL_CUES]), { wrapper: wrap({ ...FILLS, 'pane.screen:still:right': 'other', 'react.press': 'press' }) });
    expect(fetched()).toEqual(['/other.mp3', '/set.mp3', '/tick0.mp3', '/tick2.mp3']);
  });
});
