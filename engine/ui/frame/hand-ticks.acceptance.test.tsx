import { act, cleanup, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { MixerDeps } from '../audio/mixer.ts';
import { resetSound, setSoundPreference, stageSound } from '../audio/sound.ts';
import { renderInWorld, testCutter, testInstance, testKeeper } from '../test-world.tsx';
import { Frame } from './Frame.tsx';
import { handTicks, TICK_GAP_MS } from './hand-ticks.ts';

const fill = (entrant: number, at: number, step: number) => ({ entrant, at, kind: 'text', level: 1, step });

describe('handTicks', () => {
  test('no card has no tick and one card ticks at once, and the gap is 24 ms', () => {
    expect(handTicks([])).toEqual([]);
    expect(handTicks([0])).toEqual([fill(0, 0, 0)]);
    expect(TICK_GAP_MS).toBe(24);
  });

  test('cards 30 ms apart each tick, their steps counted 0, 1, 2, 3, 0, and the argument is left alone', () => {
    const delays = Object.freeze([0, 0.03, 0.06, 0.09, 0.12]);
    expect(handTicks(delays)).toEqual([fill(0, 0, 0), fill(1, 30, 1), fill(2, 60, 2), fill(3, 90, 3), fill(4, 120, 0)]);
    expect(delays).toEqual([0, 0.03, 0.06, 0.09, 0.12]);
  });

  test('a card exactly the gap after the last tick ticks', () => {
    expect(handTicks([0, 0.024, 0.048])).toEqual([fill(0, 0, 0), fill(1, 24, 1), fill(2, 48, 2)]);
  });

  test('a card nearer than the gap is passed over, and the steps count the ticks and not the cards', () => {
    expect(handTicks([0, 0.01, 0.02, 0.03, 0.04, 0.05, 0.06])).toEqual([fill(0, 0, 0), fill(3, 30, 1), fill(6, 60, 2)]);
  });

  test('cards at one moment tick once', () => {
    expect(handTicks([0, 0, 0])).toEqual([fill(0, 0, 0)]);
  });

  test.each([['60 cards over 0.42s, the last at 0.42s', 59], ['60 cards over 0.42s, in steps of 0.42s / 60', 60]] as const)('%s tick at most 18 times, never closer than the gap', (_name, over) => {
    const delays = Array.from({ length: 60 }, (_, i) => (i * 0.42) / over);
    const ticks = handTicks(delays);
    expect(ticks.length).toBeGreaterThan(0);
    expect(ticks.length).toBeLessThanOrEqual(18);
    ticks.forEach((t, i) => {
      expect(t.step).toBe(i % 4);
      expect(t.kind).toBe('text');
      expect(t.level).toBe(1);
      expect(Number.isInteger(t.at)).toBe(true);
      if (i > 0) expect(t.at - ticks[i - 1]!.at).toBeGreaterThanOrEqual(TICK_GAP_MS);
    });
  });
});

/* The deal through the Frame, heard as a source's `start` carrying the src through the bytes, the decoded buffer and the source. */
const started: { name: string; at: number }[] = [];
const param = () => ({ value: 1, cancelScheduledValues: vi.fn(), setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn(), setTargetAtTime: vi.fn() });
const deps: MixerDeps = {
  makeContext: () => ({
    currentTime: 0, destination: {},
    resume: vi.fn(async () => {}), suspend: vi.fn(async () => {}),
    decodeAudioData: vi.fn(async (bytes: ArrayBuffer) => ({ duration: 1, src: new TextDecoder().decode(bytes) })),
    createGain: () => ({ gain: param(), connect: vi.fn(), disconnect: vi.fn() }),
    createBufferSource: () => {
      const source = { buffer: null as unknown, loop: false, onended: null, connect: vi.fn(), disconnect: vi.fn(), stop: vi.fn(), start: vi.fn(() => { started.push({ name: (source.buffer as { src: string }).src.slice(1, -'.wav'.length), at: performance.now() }); }) };
      return source;
    },
  }) as unknown as ReturnType<MixerDeps['makeContext']>,
  fetchBytes: async (src) => new TextEncoder().encode(src).buffer as ArrayBuffer,
  now: () => 0,
};

const NAMES = ['pane.open:smooth', 'pane.close:smooth', 'pane.open:still', 'pane.close:still', 'fill.text:0', 'fill.text:1', 'fill.text:2', 'fill.text:3'];
const cues = Object.fromEntries(NAMES.map((n) => [n, n]));
const slots = NAMES.map((n) => ({ key: n, src: `/${n}.wav`, bus: 'interface' as const, caption: n, captionKind: 'incidental' as const }));
const TICKS = ['fill.text:0', 'fill.text:1', 'fill.text:2'];

/** What was heard since the last call, as names in the order the sources started, and forgotten. */
const heard = () => started.splice(0).map((s) => s.name);
/* The deal's ticks are dropped by design when their timer fires more than 60 ms after its time, so the clock is the test's own: `handButton` finds the button on the real clock (a `findBy` polls with
 * timers), then puts the test on vitest's fake one before the first press, and `wait` moves it by the time it would have waited. */
const wait = (ms: number) => act(async () => { if (vi.isFakeTimers()) await vi.advanceTimersByTimeAsync(ms); else await new Promise<void>((r) => setTimeout(r, ms)); });
const user = () => userEvent.setup({ advanceTimers: (ms) => { if (vi.isFakeTimers()) vi.advanceTimersByTime(ms); } });
/* Testing Library only knows jest's fake timers: it drains its async wrapper with a `setTimeout(0)` that it advances only where a `jest` global answers, so vitest's clock is named to it. */
const onFakeClock = <T,>(found: Promise<T>) => found.then((el) => { vi.useFakeTimers(); vi.stubGlobal('jest', { advanceTimersByTime: (ms: number) => vi.advanceTimersByTime(ms) }); return el; });
const handButton = () => onFakeClock(screen.findByRole('button', { name: /^Hand, 3 postcards/u }));

/** A signed-in account holding three kinds of card, on the Main board, with the glass's motion as `motion` says. */
async function frame(motion: 'full' | 'reduce') {
  document.documentElement.setAttribute('data-kb-motion', motion);
  const cards = [testInstance.cards[0]!, testKeeper, testCutter];
  renderInWorld(<Frame><p>page</p></Frame>, {
    instance: { ...testInstance, cards },
    sounds: { slots },
    glassSounds: { cues },
    seed: (fake) => {
      const me = fake.seed.account('me', { seasoned: true });
      fake.seed.character(me, 'Pipewrench', 'face');
      fake.seed.settle({ wallet: { [me]: 240 } });
      fake.seed.cards(me, Object.fromEntries(cards.map((c) => [c.key, 1])));
      fake.signInAs(me);
    },
  });
  const hand = await handButton();
  await act(async () => { document.dispatchEvent(new Event('pointerdown', { bubbles: true })); });
  await wait(60);
  heard();
  return hand;
}

/* The Interface bus is held on by a stage: the signed-in Frame settles the account's own preference (off) over a plain `setSoundPreference`. */
let release: (() => void) | null = null;
const listen = () => {
  release?.();
  resetSound(deps);
  setSoundPreference({ gameSound: 'off', gameVolume: 100, interfaceSound: 'on', interfaceVolume: 100, captions: 'all' });
  release = stageSound({ gameSound: 'off', interfaceSound: 'on' });
};

beforeEach(() => {
  started.length = 0;
  localStorage.clear();
  sessionStorage.clear();
  window.history.replaceState(null, '', '/');
  listen();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  release?.();
  release = null;
  resetSound();
  document.documentElement.removeAttribute('data-kb-motion');
});

describe('the hand\'s deal and gather', () => {
  test('opening is heard as pane.open once and, within 500 ms, one tick for each card in order', async () => {
    const hand = await frame('full');
    const from = performance.now();
    await user().click(hand);
    await wait(700);
    const at = started.map((s) => s.at - from);
    const got = heard();
    expect(got.filter((n) => n === 'pane.open:smooth')).toHaveLength(1);
    expect(got.filter((n) => n.startsWith('fill.'))).toEqual(TICKS);
    expect(Math.max(...at)).toBeLessThan(500);
  });

  test('closing, once the opening\'s ticks are done, is heard as pane.close once and the same ticks', async () => {
    const hand = await frame('full');
    await user().click(hand);
    await wait(700);
    expect(heard().filter((n) => n.startsWith('fill.'))).toEqual(TICKS);
    await user().click(hand);
    await wait(700);
    const got = heard();
    expect(got.filter((n) => n === 'pane.close:smooth')).toHaveLength(1);
    expect(got.filter((n) => n.startsWith('fill.'))).toEqual(TICKS);
  });

  test('at full motion each is heard with its ticks, and at reduced motion with none', async () => {
    const hand = await frame('full');
    await user().click(hand);
    await wait(700);
    expect(heard()).toContain('fill.text:0');
    cleanup();
    listen();
    const still = await frame('reduce');
    await user().click(still);
    await wait(700);
    expect(heard()).toEqual(['pane.open:still']);
    await user().click(still);
    await wait(700);
    expect(heard()).toEqual(['pane.close:still']);
  });
});
