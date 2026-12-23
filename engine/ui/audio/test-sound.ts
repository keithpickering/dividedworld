/**
 * The sound page's deps, faked, for the screens' tests (the Settings and welcome sound rows): `fakeSound()` swaps the page's mixer for one
 * over a context that decodes every file to a second and a half, and says which files were fetched, so a test sees a preview play.
 */
import { act } from '@testing-library/react';
import { vi } from 'vitest';
import type { AudioContextLike, MediaSourceLike, SourceLike } from './mixer.ts';
import { resetSound, setSoundPreference } from './sound.ts';

const param = () => ({ value: 1, cancelScheduledValues: vi.fn(), setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn(), setTargetAtTime: vi.fn() });

export function fakeSound(): { readonly fetched: ReturnType<typeof vi.fn>; readonly sources: SourceLike[]; readonly mediaSources: MediaSourceLike[] } {
  const sources: SourceLike[] = [];
  const mediaSources: MediaSourceLike[] = [];
  const fetched = vi.fn(async (_src: string) => new ArrayBuffer(8));
  const makeContext = (): AudioContextLike => ({
    currentTime: 0, destination: {},
    resume: vi.fn(async () => {}), suspend: vi.fn(async () => {}),
    decodeAudioData: vi.fn(async () => ({ duration: 1.5 })),
    createGain: () => ({ gain: param(), connect: vi.fn(), disconnect: vi.fn() }),
    createMediaElementSource: () => { const s = { connect: vi.fn(), disconnect: vi.fn() }; mediaSources.push(s); return s; },
    createBufferSource: () => { const s = { buffer: null, loop: false, onended: null, connect: vi.fn(), disconnect: vi.fn(), start: vi.fn(), stop: vi.fn() }; sources.push(s); return s; },
  });
  resetSound({ makeContext, fetchBytes: fetched, now: () => 0 });
  return { fetched, sources, mediaSources };
}

const CLICK = { key: 'board.navigate', src: '/click.mp3', bus: 'interface' as const, caption: 'A click', captionKind: 'incidental' as const };

/**
 * A page whose instance names a board click, with Interface sounds on: `world` goes to `renderIn`, and `heard()` waits for the loads out
 * and counts the clicks sounded so far.
 */
export function boardClick() {
  const { sources } = fakeSound();
  setSoundPreference({ gameSound: 'off', gameVolume: 100, interfaceSound: 'on', interfaceVolume: 100, captions: 'important' });
  return {
    world: { sounds: { slots: [CLICK] }, boardSounds: { navigate: CLICK.key } },
    heard: async () => {
      for (let i = 0; i < 3; i++) await act(async () => { await new Promise<void>((resolve) => setTimeout(resolve, 0)); });
      return sources.length;
    },
  };
}

/** The stamp's lead in the tests' worlds (`keyedSound`), as the instance's board sounds name one. */
export const TEST_LEAD_MS = 224;

/**
 * A page that says which of the board's sounds it played, with Interface sounds on unless told: the click (`board.navigate`), the stamp
 * (`board.land`) and its still render (`board.land-still`), each decoded to a buffer that carries its own key. `world` goes to `renderIn`
 * (`named: false` leaves the stamp unnamed), `heard` is every sound started so far and `fetched` every file asked for. `unlock` gives the
 * page its gesture and lets the warmed files load; something must have mounted the page's sound first.
 */
export function keyedSound(o: { readonly on?: boolean; readonly named?: boolean } = {}) {
  const heard: string[] = [];
  const fetched: string[] = [];
  const keyOfSrc = (src: string) => src.slice(1, -'.wav'.length);
  resetSound({
    makeContext: (): AudioContextLike => ({
      currentTime: 0, destination: {},
      resume: vi.fn(async () => {}), suspend: vi.fn(async () => {}),
      decodeAudioData: vi.fn(async (bytes: ArrayBuffer) => ({ duration: 1, src: new TextDecoder().decode(bytes) })),
      createGain: () => ({ gain: param(), connect: vi.fn(), disconnect: vi.fn() }),
      createMediaElementSource: () => ({ connect: vi.fn(), disconnect: vi.fn() }),
      createBufferSource: () => {
        const s = { buffer: null as unknown, loop: false, onended: null, connect: vi.fn(), disconnect: vi.fn(), stop: vi.fn(), start: vi.fn(() => { heard.push(keyOfSrc((s.buffer as { src: string }).src)); }) };
        return s;
      },
    }),
    fetchBytes: async (src) => { fetched.push(keyOfSrc(src)); return new TextEncoder().encode(src).buffer as ArrayBuffer; },
    now: () => 0,
  });
  setSoundPreference({ gameSound: 'off', gameVolume: 100, interfaceSound: o.on === false ? 'off' : 'on', interfaceVolume: 100, captions: 'important' });
  const slots = ['board.navigate', 'board.land', 'board.land-still'].map((key) => ({ key, src: `/${key}.wav`, bus: 'interface' as const, caption: key, captionKind: 'incidental' as const }));
  return {
    heard,
    fetched,
    world: {
      sounds: { slots },
      boardSounds: { navigate: 'board.navigate', ...(o.named === false ? {} : { land: { key: 'board.land', still: 'board.land-still', leadMs: TEST_LEAD_MS } }) },
    },
    unlock: async () => {
      await act(async () => { document.dispatchEvent(new Event('pointerdown', { bubbles: true })); });
      for (let i = 0; i < 6; i++) await act(async () => { await new Promise<void>((resolve) => setTimeout(resolve, 0)); });
    },
  };
}
