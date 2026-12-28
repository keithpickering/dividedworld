import { act, cleanup, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { StrictMode } from 'react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { MixerDeps } from '../audio/mixer.ts';
import { resetSound, setSoundPreference, useSound } from '../audio/sound.ts';
import { renderInWorld, testCutter, testInstance, testKeeper } from '../test-world.tsx';
import { PlayProvider, usePlay } from './play.tsx';

/* The sounds are heard as a source's `start`, carrying the src through the bytes, the decoded buffer and the source. */
const started: string[] = [];
const param = () => ({ value: 1, cancelScheduledValues: vi.fn(), setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn(), setTargetAtTime: vi.fn() });
const deps: MixerDeps = {
  makeContext: () => ({
    currentTime: 0, destination: {},
    resume: vi.fn(async () => {}), suspend: vi.fn(async () => {}),
    decodeAudioData: vi.fn(async (bytes: ArrayBuffer) => ({ duration: 1, src: new TextDecoder().decode(bytes) })),
    createGain: () => ({ gain: param(), connect: vi.fn(), disconnect: vi.fn() }),
    createBufferSource: () => {
      const source = { buffer: null as unknown, loop: false, onended: null, connect: vi.fn(), disconnect: vi.fn(), stop: vi.fn(), start: vi.fn(() => { started.push((source.buffer as { src: string }).src); }) };
      return source;
    },
  }) as unknown as ReturnType<MixerDeps['makeContext']>,
  fetchBytes: async (src) => new TextEncoder().encode(src).buffer as ArrayBuffer,
  now: () => 0,
};

const NAMES = ['card.arm:sweet', 'card.arm:salty', 'card.arm:pepperoni', 'card.disarm'];
const mapOf = (names: readonly string[]) => Object.fromEntries(names.map((n) => [n, n]));
const slotsOf = (names: readonly string[]) => names.map((n) => ({ key: n, src: `/${n}.wav`, bus: 'interface' as const, caption: n, captionKind: 'incidental' as const }));
/** The sounds heard so far as their names, and forgotten. */
const heard = () => started.splice(0).map((s) => s.slice(1, -'.wav'.length));

/* One card of each flavor: the test instance's Whoops! (salty), and the world's sweet and pepperoni ones. */
const instance = { ...testInstance, cards: [testInstance.cards[0]!, testKeeper, testCutter] };
const FLAVOR_CARD = { sweet: testKeeper.key, salty: testInstance.cards[0]!.key, pepperoni: testCutter.key } as const;

function Pad() {
  const play = usePlay();
  useSound();
  return (
    <>
      <output aria-label="armed">{play?.armed ?? 'none'}</output>
      {Object.entries(FLAVOR_CARD).map(([flavor, key]) => <button key={key} type="button" onClick={() => play?.arm(key)}>{`arm ${flavor}`}</button>)}
      <button type="button" onClick={() => play?.arm(null)}>put back</button>
    </>
  );
}

const ticks = async () => { for (let i = 0; i < 6; i++) await act(async () => { await new Promise<void>((r) => setTimeout(r, 0)); }); };
const armedNow = () => screen.getByLabelText('armed').textContent;
const press = async (name: string) => { await userEvent.click(screen.getByRole('button', { name })); await ticks(); };

/** Renders the provider with a pad of buttons, signed in unless said, and settles until the account is known. */
async function setup(o: { strict?: boolean; names?: readonly string[]; signedIn?: boolean } = {}) {
  const names = o.names ?? NAMES;
  const el = <PlayProvider><Pad /></PlayProvider>;
  const world = renderInWorld(o.strict ? <StrictMode>{el}</StrictMode> : el, {
    instance,
    sounds: { slots: slotsOf(names) },
    glassSounds: { cues: mapOf(names) },
    seed: (fake) => {
      if (o.signedIn === false) return null;
      const me = fake.seed.account('me');
      fake.seed.character(me, 'Pipewrench', 'face');
      fake.signInAs(me);
      return me;
    },
  });
  await act(async () => { document.dispatchEvent(new Event('pointerdown', { bubbles: true })); });
  await ticks();
  await act(async () => { await new Promise<void>((r) => setTimeout(r, 30)); });
  return world;
}

beforeEach(() => {
  started.length = 0;
  resetSound(deps);
  setSoundPreference({ gameSound: 'off', gameVolume: 100, interfaceSound: 'on', interfaceVolume: 100, captions: 'all' });
});
afterEach(() => { cleanup(); resetSound(); });

describe.each([[false], [true]])('arming and putting a card back (StrictMode %s)', (strict) => {
  test.each(['sweet', 'salty', 'pepperoni'] as const)('arming a %s card with none armed sounds its own flavor once', async (flavor) => {
    await setup({ strict });
    expect(heard()).toEqual([]);
    await press(`arm ${flavor}`);
    expect(armedNow()).toBe(FLAVOR_CARD[flavor]);
    expect(heard()).toEqual([`card.arm:${flavor}`]);
  });

  test('putting the armed card back sounds card.disarm once, and putting back with none armed sounds nothing', async () => {
    await setup({ strict });
    await press('put back');
    expect(heard()).toEqual([]);
    await press('arm sweet');
    heard();
    await press('put back');
    expect(armedNow()).toBe('none');
    expect(heard()).toEqual(['card.disarm']);
    await press('put back');
    expect(heard()).toEqual([]);
  });

  test('arming another card while one is armed sounds the new one alone, and arming the armed card again sounds nothing', async () => {
    await setup({ strict });
    await press('arm sweet');
    heard();
    await press('arm salty');
    expect(armedNow()).toBe(FLAVOR_CARD.salty);
    expect(heard()).toEqual(['card.arm:salty']);
    await press('arm salty');
    expect(armedNow()).toBe(FLAVOR_CARD.salty);
    expect(heard()).toEqual([]);
  });

  test('a sign-out with a card armed sounds nothing', async () => {
    const { fake } = await setup({ strict });
    await press('arm pepperoni');
    expect(heard()).toEqual(['card.arm:pepperoni']);
    await act(async () => { await fake.signOut(); });
    await ticks();
    expect(armedNow()).toBe('none');
    expect(heard()).toEqual([]);
  });
});

describe('the first render', () => {
  test.each([[false], [true]])('sounds nothing, signed out or in, and the first press after it sounds (StrictMode %s)', async (strict) => {
    await setup({ strict, signedIn: false });
    expect(heard()).toEqual([]);
    cleanup();
    resetSound(deps);
    setSoundPreference({ gameSound: 'off', gameVolume: 100, interfaceSound: 'on', interfaceVolume: 100, captions: 'all' });
    await setup({ strict });
    expect(heard()).toEqual([]);
    await press('arm salty');
    expect(heard()).toEqual(['card.arm:salty']);
  });
});

describe('where nothing is to be heard', () => {
  test('[holds] with a map that names neither cue, arming and putting back play nothing and armed still changes', async () => {
    await setup({ names: ['pane.open:smooth'] });
    await press('arm sweet');
    expect(armedNow()).toBe(FLAVOR_CARD.sweet);
    await press('put back');
    expect(armedNow()).toBe('none');
    expect(heard()).toEqual([]);
  });

  test('[holds] with Interface sounds off, nothing is heard', async () => {
    await setup();
    setSoundPreference({ gameSound: 'off', gameVolume: 100, interfaceSound: 'off', interfaceVolume: 100, captions: 'all' });
    await ticks();
    await press('arm salty');
    expect(armedNow()).toBe(FLAVOR_CARD.salty);
    await press('put back');
    expect(armedNow()).toBe('none');
    expect(heard()).toEqual([]);
  });
});
