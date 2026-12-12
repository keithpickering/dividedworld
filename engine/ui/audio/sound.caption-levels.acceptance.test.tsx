import { act, cleanup } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { renderInWorld } from '../test-world.tsx';
import { captions } from './captions.ts';
import { resetSound, setSoundPreference, stageSound, useSound, type SoundPlay, type SoundPreference } from './sound.ts';
import { fakeSound } from './test-sound.ts';
import type { SoundSlot } from './types.ts';

const slots: SoundSlot[] = [
  { key: 'imp', src: 'imp.mp3', bus: 'game', caption: 'Audience laughs', captionKind: 'important' },
  { key: 'inc', src: 'inc.mp3', bus: 'game', caption: 'Tape lifts', captionKind: 'incidental' },
  { key: 'ui', src: 'ui.mp3', bus: 'interface', caption: 'Coin chimes', captionKind: 'incidental' },
];

let sound!: SoundPlay;
function Probe() { sound = useSound(); return null; }

const pref = (p: Partial<SoundPreference> & Pick<SoundPreference, 'captions'>): SoundPreference => ({ gameSound: 'off', gameVolume: 80, interfaceSound: 'off', interfaceVolume: 80, ...p });
const lines = () => captions.lines().map((l) => l.text);
const flush = async () => { for (let i = 0; i < 12; i++) await Promise.resolve(); };
const gesture = () => act(async () => { document.dispatchEvent(new Event('pointerdown')); await flush(); });
const mount = () => { fakeSound(); renderInWorld(<Probe />, { sounds: { slots } }); };
/** Play a slot and let its answer settle. */
const play = (key: string, opts?: Parameters<SoundPlay['play']>[1]) => act(async () => { await sound.play(key, opts); await flush(); });

beforeEach(() => { captions.reset(); });
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  resetSound();
  captions.setLevel('important');
  captions.reset();
});

describe('the preference sets the level', () => {
  test.each(['all', 'off'] as const)('a preference of captions %s sets the page store to it', (level) => {
    mount();
    act(() => setSoundPreference(pref({ captions: level })));
    expect(captions.level()).toBe(level);
  });

  test('staging the game sound over a preference of off leaves the level at off', () => {
    mount();
    act(() => setSoundPreference(pref({ captions: 'off' })));
    const release = stageSound({ gameSound: 'on' });
    expect(captions.level()).toBe('off');
    release();
  });
});

describe('a play says its caption by its kind', () => {
  test('at important, a skipped incidental game sound says nothing', async () => {
    mount();
    act(() => setSoundPreference(pref({ captions: 'important' })));
    await play('inc');
    expect(lines()).toEqual([]);
  });

  test('at all, a skipped incidental game sound says its caption', async () => {
    mount();
    act(() => setSoundPreference(pref({ captions: 'all' })));
    expect(captions.level()).toBe('all');
    await play('inc');
    expect(lines()).toEqual(['Tape lifts']);
  });

  test('a play that names the important kind says an incidental slot\'s caption at important', async () => {
    mount();
    act(() => setSoundPreference(pref({ captions: 'important' })));
    expect(captions.level()).toBe('important');
    await play('inc', { captionKind: 'important' });
    expect(lines()).toEqual(['Tape lifts']);
  });

  test('at important, a skipped important game sound says its caption', async () => {
    mount();
    act(() => setSoundPreference(pref({ captions: 'important' })));
    expect(captions.level()).toBe('important');
    await play('imp');
    expect(lines()).toEqual(['Audience laughs']);
  });

  test('a game sound that sounded for 1.5 s keeps its caption for 2500 ms from the say', async () => {
    vi.useFakeTimers();
    mount();
    act(() => setSoundPreference(pref({ captions: 'all', gameSound: 'on' })));
    await gesture();
    await play('imp');
    expect(lines()).toEqual(['Audience laughs']);
    await act(async () => { vi.advanceTimersByTime(2000); });
    expect(lines()).toEqual(['Audience laughs']);
    await act(async () => { vi.advanceTimersByTime(500); });
    expect(lines()).toEqual([]);
  });

  test('an interface sound that sounded for 1.5 s keeps its caption for 2500 ms from the say', async () => {
    vi.useFakeTimers();
    mount();
    act(() => setSoundPreference(pref({ captions: 'all', interfaceSound: 'on' })));
    await gesture();
    await play('ui');
    expect(lines()).toEqual(['Coin chimes']);
    await act(async () => { vi.advanceTimersByTime(2400); });
    expect(lines()).toEqual(['Coin chimes']);
    await act(async () => { vi.advanceTimersByTime(100); });
    expect(lines()).toEqual([]);
  });

  test('[holds] an interface sound with its bus off is not captioned, whatever the level', async () => {
    mount();
    act(() => setSoundPreference(pref({ captions: 'all', interfaceSound: 'off' })));
    await play('ui');
    expect(lines()).toEqual([]);
  });
});

describe('a held caption follows the level', () => {
  test('an incidental hold shows when the level is raised to all and goes at its release', () => {
    mount();
    act(() => setSoundPreference(pref({ captions: 'important' })));
    act(() => sound.holdCaption('inc', 'h'));
    act(() => setSoundPreference(pref({ captions: 'all' })));
    expect(captions.level()).toBe('all');
    expect(lines()).toEqual(['Tape lifts']);
    act(() => sound.releaseCaption('h'));
    expect(lines()).toEqual([]);
  });
});
