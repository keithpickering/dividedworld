import { useEffect, type ReactNode } from 'react';
import { cleanup, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { AudioContextLike, MixerDeps } from '../audio/mixer.ts';
import { resetSound, useSound, type SoundPlay } from '../audio/sound.ts';
import { useGameSound } from '../audio/useGameSound.ts';
import type { CardUi } from '../cards/types.ts';
import { renderInWorld } from '../test-world.tsx';
import { FrontDoor } from './FrontDoor.tsx';

const param = () => ({ value: 1, cancelScheduledValues: vi.fn(), setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn(), setTargetAtTime: vi.fn() });

/** Deps of the test's own: a context that reads 'suspended' until a resume has resolved, or whose resume always refuses. */
function fakeDeps(refuse = false): MixerDeps {
  const makeContext = (): AudioContextLike => {
    let running = false;
    return {
      currentTime: 0, destination: {},
      get state() { return running ? 'running' : 'suspended'; },
      resume: vi.fn(async () => {
        if (refuse) throw new Error('refused');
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

const gameSlot = { key: 'thud', src: '/thud.mp3', bus: 'game' as const, caption: 'A thud', captionKind: 'important' as const };
const interfaceSlot = { key: 'chime', src: '/chime.mp3', bus: 'interface' as const, caption: 'A chime', captionKind: 'important' as const };
const art = { color: 'currentColor', ink: 'currentColor', canvas: '', mark: '', credit: 'Test' };
/* 'whoops' is the card the test instance's front door stages a play of. */
const withSounds: CardUi = { key: 'whoops', Effect: ({ children }: { children?: ReactNode }) => <div>{children}</div>, describe: () => 'A test card.', art, sounds: ['thud'] } as unknown as CardUi;
const withoutSounds: CardUi = { ...withSounds, sounds: undefined } as unknown as CardUi;
const listening: CardUi = {
  ...withSounds,
  Effect: ({ children }: { children?: ReactNode }) => {
    const { on, set, label } = useGameSound();
    return <div>{children}<button type="button" aria-pressed={on} onClick={() => set(!on)}>{label}</button></div>;
  },
} as unknown as CardUi;

let play: SoundPlay | null = null;
function Probe() {
  const p = useSound();
  useEffect(() => { play = p; }, [p]);
  return null;
}
const heard = async (slot: { readonly key: string }) => (await play!.play(slot.key)) !== null;
const doorButton = () => screen.getByRole('button', { name: /^Sound: (on|off)$/ });

function draw(card: CardUi, sounds: { slots: readonly (typeof gameSlot | typeof interfaceSlot)[] } = { slots: [gameSlot, interfaceSlot] }) {
  return renderInWorld(<><FrontDoor /><Probe /></>, { cards: [card], sounds });
}

beforeEach(() => { play = null; resetSound(fakeDeps()); });
afterEach(() => { cleanup(); resetSound(); });

describe('the front door\'s sound button', () => {
  test('before any gesture it reads off and is not pressed', () => {
    draw(withSounds);
    expect(doorButton()).toHaveTextContent('Sound: off');
    expect(doorButton()).toHaveAttribute('aria-pressed', 'false');
  });

  test('one press turns it on and the game bus is heard', async () => {
    draw(withSounds);
    await userEvent.click(doorButton());
    await settle();
    expect(doorButton()).toHaveTextContent('Sound: on');
    expect(doorButton()).toHaveAttribute('aria-pressed', 'true');
    expect(await heard(gameSlot)).toBe(true);
  });

  test('a second press mutes both buses, and a third brings both back', async () => {
    draw(withSounds);
    await userEvent.click(doorButton());
    await settle();
    await userEvent.click(doorButton());
    await settle();
    expect(doorButton()).toHaveTextContent('Sound: off');
    expect(await heard(gameSlot)).toBe(false);
    expect(await heard(interfaceSlot)).toBe(false);
    await userEvent.click(doorButton());
    await settle();
    expect(doorButton()).toHaveTextContent('Sound: on');
    expect(await heard(gameSlot)).toBe(true);
    expect(await heard(interfaceSlot)).toBe(true);
  });

  test('a click anywhere else on the page turns it on without a press of the button', async () => {
    draw(withSounds);
    expect(doorButton()).toHaveTextContent('Sound: off');
    await userEvent.click(screen.getByRole('heading', { level: 1 }));
    await settle();
    expect(doorButton()).toHaveTextContent('Sound: on');
  });

  test('with an interface slot in the sounds, one press lets the interface bus be heard', async () => {
    draw(withSounds);
    await userEvent.click(doorButton());
    await settle();
    expect(await heard(interfaceSlot)).toBe(true);
  });

  test('when the browser refuses to resume the audio, the button still reads off', async () => {
    resetSound(fakeDeps(true));
    draw(withSounds);
    expect(doorButton()).toHaveTextContent('Sound: off');
    await userEvent.click(doorButton());
    await settle();
    expect(doorButton()).toHaveTextContent('Sound: off');
  });

  test('[holds] with no card that has sounds and no interface slot there is no button', () => {
    draw(withoutSounds, { slots: [gameSlot] });
    expect(screen.queryByRole('button', { name: /^Sound: (on|off)$/ })).toBeNull();
  });

  test('with no card that has sounds but an interface slot among the sounds, the button is drawn', () => {
    draw(withoutSounds, { slots: [interfaceSlot] });
    expect(doorButton()).toBeInTheDocument();
  });
});

describe('a card that listens to the game sound on the door', () => {
  test('before any gesture its button is named Sound and is not pressed', () => {
    draw(listening);
    const button = screen.getByRole('button', { name: 'Sound' });
    expect(button).toHaveAttribute('aria-pressed', 'false');
  });

  test('the door\'s button pressed once turns the card\'s button on', async () => {
    draw(listening);
    await userEvent.click(doorButton());
    await settle();
    expect(screen.getByRole('button', { name: 'Sound' })).toHaveAttribute('aria-pressed', 'true');
  });

  test('the card\'s button pressed then turns the door\'s button off', async () => {
    draw(listening);
    await userEvent.click(doorButton());
    await settle();
    await userEvent.click(screen.getByRole('button', { name: 'Sound' }));
    await settle();
    expect(doorButton()).toHaveTextContent('Sound: off');
  });
});

describe('useGameSound outside the door', () => {
  test('its label is Game sounds', () => {
    let label = '';
    function Reader() {
      label = useGameSound().label;
      return null;
    }
    renderInWorld(<Reader />);
    expect(label).toBe('Game sounds');
  });
});
