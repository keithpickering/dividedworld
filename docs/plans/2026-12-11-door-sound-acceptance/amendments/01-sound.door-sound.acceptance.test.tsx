import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import type { AudioContextLike, MixerDeps } from './mixer.ts';
import { createSound, resetSound, stageSound, useSoundUnlocked, type SoundPage, type SoundPreference } from './sound.ts';

const param = () => ({ value: 1, cancelScheduledValues: vi.fn(), setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn(), setTargetAtTime: vi.fn() });

/** Deps of the test's own: a context whose resume answers as told, and reads 'suspended' until a resume has resolved. */
function fakeDeps(resumes: ('resolve' | 'reject')[] = []): MixerDeps {
  const makeContext = (): AudioContextLike => {
    let running = false;
    return {
      currentTime: 0, destination: {},
      get state() { return running ? 'running' : 'suspended'; },
      resume: vi.fn(async () => {
        if (resumes.shift() === 'reject') throw new Error('refused');
        running = true;
      }),
      suspend: vi.fn(async () => {}),
      decodeAudioData: vi.fn(async () => ({ duration: 1 })),
      createGain: () => ({ gain: param(), connect: vi.fn(), disconnect: vi.fn() }),
      createBufferSource: () => ({ buffer: null, loop: false, onended: null, connect: vi.fn(), disconnect: vi.fn(), start: vi.fn(), stop: vi.fn() }),
    } as unknown as AudioContextLike;
  };
  return { makeContext, fetchBytes: async () => new ArrayBuffer(8), now: () => 0 };
}
const settle = () => new Promise<void>((r) => setTimeout(r, 0));
const gesture = () => document.dispatchEvent(new Event('pointerdown'));
const gameSlot = { key: 'g', src: '/g.mp3', bus: 'game' as const, caption: 'A game sound', captionKind: 'important' as const };
const interfaceSlot = { key: 'i', src: '/i.mp3', bus: 'interface' as const, caption: 'An interface sound', captionKind: 'important' as const };
const heard = async (page: SoundPage, slot: typeof gameSlot | typeof interfaceSlot) => (await page.mixer.play(slot)) !== null;
const pref = (extra: Partial<SoundPreference> = {}): SoundPreference => ({ gameSound: 'off', gameVolume: 80, interfaceSound: 'off', interfaceVolume: 80, captions: 'important', ...extra });

/** A page armed and unlocked by one gesture, the way a visitor's first press does it. */
async function unlocked(page: SoundPage) {
  page.arm();
  gesture();
  await settle();
}

const pages: SoundPage[] = [];
const made = (deps: MixerDeps = fakeDeps()) => { const p = createSound(deps); pages.push(p); return p; };
afterEach(() => {
  cleanup();
  for (const p of pages.splice(0)) p.dispose();
  resetSound();
});

describe('the page knows whether it is unlocked', () => {
  test('a fresh page is not unlocked', () => {
    const page = made();
    expect(page.unlocked()).toBe(false);
  });

  test('a gesture unlocks it', async () => {
    const page = made();
    await unlocked(page);
    expect(page.unlocked()).toBe(true);
  });

  test('a gesture whose resume is refused leaves it locked, and the next gesture whose resume answers unlocks it', async () => {
    const page = made(fakeDeps(['reject']));
    page.arm();
    gesture();
    await settle();
    expect(page.unlocked()).toBe(false);
    gesture();
    await settle();
    expect(page.unlocked()).toBe(true);
  });

  test('onUnlock calls its function once, on the first unlock', async () => {
    const page = made();
    const fn = vi.fn();
    page.onUnlock(fn);
    await unlocked(page);
    expect(fn).toHaveBeenCalledTimes(1);
    gesture();
    await settle();
    expect(fn).toHaveBeenCalledTimes(1);
  });

  test('the way onUnlock returns stops it', async () => {
    const page = made();
    const fn = vi.fn();
    const stop = page.onUnlock(fn);
    stop();
    await unlocked(page);
    expect(fn).not.toHaveBeenCalled();
  });
});

describe('a stage may name the interface bus too', () => {
  test('with no preference, a stage with both on is heard on both', async () => {
    const page = made();
    page.stageSound({ gameSound: 'on', interfaceSound: 'on' });
    await unlocked(page);
    expect(await heard(page, gameSlot)).toBe(true);
    expect(await heard(page, interfaceSlot)).toBe(true);
  });

  test('[holds] with no preference, a stage with the interface off is heard on the game bus alone', async () => {
    const page = made();
    page.stageSound({ gameSound: 'on', interfaceSound: 'off' });
    await unlocked(page);
    expect(await heard(page, gameSlot)).toBe(true);
    expect(await heard(page, interfaceSlot)).toBe(false);
  });

  test('[holds] with no preference, a stage that does not name the interface leaves it off', async () => {
    const page = made();
    page.stageSound({ gameSound: 'on' });
    await unlocked(page);
    expect(await heard(page, gameSlot)).toBe(true);
    expect(await heard(page, interfaceSlot)).toBe(false);
  });

  test('over a preference with both off, a stage with both on is heard, and its release puts both back off', async () => {
    const page = made();
    page.setSoundPreference(pref());
    const release = page.stageSound({ gameSound: 'on', interfaceSound: 'on' });
    await unlocked(page);
    expect(await heard(page, gameSlot)).toBe(true);
    expect(await heard(page, interfaceSlot)).toBe(true);
    release();
    expect(await heard(page, gameSlot)).toBe(false);
    expect(await heard(page, interfaceSlot)).toBe(false);
  });

  test('[holds] over a preference with the interface on, a stage that does not name it leaves it on, and holds the game off', async () => {
    const page = made();
    page.setSoundPreference(pref({ interfaceSound: 'on' }));
    page.stageSound({ gameSound: 'off' });
    await unlocked(page);
    expect(await heard(page, interfaceSlot)).toBe(true);
    expect(await heard(page, gameSlot)).toBe(false);
  });

  test('over a preference with the interface on, a stage with the interface off turns it off', async () => {
    const page = made();
    page.setSoundPreference(pref({ interfaceSound: 'on' }));
    page.stageSound({ gameSound: 'on', interfaceSound: 'off' });
    await unlocked(page);
    expect(await heard(page, gameSlot)).toBe(true);
    expect(await heard(page, interfaceSlot)).toBe(false);
  });

  test('of two stages the newest that names the interface wins: the newer one that does not name it leaves the older one\'s', async () => {
    const page = made();
    page.stageSound({ gameSound: 'on', interfaceSound: 'on' });
    page.stageSound({ gameSound: 'on' });
    await unlocked(page);
    expect(await heard(page, interfaceSlot)).toBe(true);
  });
});

describe('useSoundUnlocked', () => {
  function Reader() {
    const on = useSoundUnlocked();
    return <p>{on ? 'unlocked' : 'locked'}</p>;
  }

  test('reads false, and true after the first gesture', async () => {
    resetSound(fakeDeps());
    /* Staging is what arms the page's gesture listeners here, as the door's does. */
    const release = stageSound({ gameSound: 'on' });
    render(<Reader />);
    expect(screen.getByText('locked')).toBeInTheDocument();
    await act(async () => { gesture(); await settle(); });
    expect(screen.getByText('unlocked')).toBeInTheDocument();
    release();
  });
});
