/**
 * The Hand's drawer sounds (the pane sounds plan, Task 3; design decisions 3 and 6): `pane.open` when the hand opens and `pane.close` when it closes,
 * once each, in the glass's feel, by whatever path changed the open state (a click on the hand button, Enter on it, Esc, a card picked, a press on the
 * backdrop), and nothing when a HUD mounts with the hand already open. The Frame here is the real one over a fake API, as hand-modal.test.tsx draws it,
 * through the real `useCue` path; the mounting test draws the Hud itself beneath the real providers, so it can be remounted while the play state lives on.
 */
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { StrictMode, useState } from 'react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { KayfaApi, MyCharacter } from '../data/api.ts';
import { KayfaProvider, type Kayfa } from '../context.tsx';
import { resetSound, setSoundPreference } from '../audio/sound.ts';
import { PlayerProvider } from '../player.tsx';
import { RouterProvider } from '../router.tsx';
import { testGlass } from '../test-world.tsx';
import { forgetBoard } from '../glass/back.ts';
import { CUE_WORLD, heard, warmed } from '../glass/cue-recorder.ts';
import { Frame } from './Frame.tsx';
import { Hud } from './Hud.tsx';
import { PlayProvider } from '../cards/play.tsx';
import { TipsProvider } from '../tips/Tips.tsx';
import { OpenThreadProvider } from '../thread/open.tsx';
import { ENGINE_DEFAULT_PRONOUNS } from '../../rules/pronouns.ts';

vi.mock('../audio/mixer.ts', async (orig) => (await import('../glass/cue-recorder.ts')).wrapMixer(await orig<typeof import('../audio/mixer.ts')>()));

const HELD = [{ card: 'whoops', held: 2 }, { card: 'stick-around', held: 1 }];
const mine = (id: string, name: string): MyCharacter => ({
  id, name, pronouns: ENGINE_DEFAULT_PRONOUNS, class: 'heel', classSince: '2026-10-01T00:00:00Z', classShownAt: null, classDueAt: null, turnOpensAt: null, debutedAt: '2026-10-01T00:00:00Z',
  retiredAt: null, pendingTurn: null, presenceHidden: false,
});


function world(cues: Readonly<Record<string, string>> = CUE_WORLD.glassSounds.cues) {
  const api = {
    now: () => Date.now(),
    jobStatus: async () => [],
    session: async () => ({ signedIn: true, account: 'acc' }),
    onSession: () => () => {},
    myCharacters: async () => [mine('a', 'Pipewrench')],
    wallet: async () => ({ balance: 240, cap: 600 }),
    myCards: async () => HELD,
    estimate: async () => ({ entries: [], lines: [], asOf: null, freshAfter: null }),
    characters: vi.fn(async () => []),
    boards: async () => [],
    nextSettlementAt: async () => '2026-10-31T08:17:00Z',
    preferences: async () => ({ tips: 'off', tipsSeen: [] }),
    alertsUnread: async () => 0,
    subscribeAccount: () => () => {},
    subscribeReach: () => () => {},
    actsById: async () => [],
    thread: async () => null,
  } as unknown as KayfaApi;
  const kayfa = {
    api,
    instance: {
      cards: [
        { key: 'whoops', name: 'Whoops!', alignment: 'salty', rarity: 'common', playPrice: () => 0 },
        { key: 'stick-around', name: 'Stick Around', alignment: 'sweet', rarity: 'common', playPrice: () => 0 },
      ],
      settings: { economy: { 'whoops.price': 100, 'stick.price': 100 } },
      classes: [{ key: 'face', name: 'Face' }, { key: 'heel', name: 'Heel' }],
    },
    ui: { glass: testGlass, sounds: CUE_WORLD.sounds, glassSounds: { cues }, licensing: { source: 'https://example.com/source', terms: 'T', credits: [] }, copy: { siteName: 'Divided World', siteTagline: 'dw.gripe', shopName: 'The Vending Machine', badges: [] }, cards: [], frontDoor: { prompt: { title: 'Who will you play as?', line: 'A test game.' } } },
    settings: { walletCap: 600, registrationMode: 'invite' },
  } as unknown as Kayfa;
  return { api, kayfa };
}

function setup(page = <p>page</p>, strict = false, cues: Readonly<Record<string, string>> = CUE_WORLD.glassSounds.cues) {
  const { kayfa, api } = world(cues);
  const tree = (
    <RouterProvider>
      <KayfaProvider value={kayfa}>
        <PlayerProvider api={api}><Frame>{page}</Frame></PlayerProvider>
      </KayfaProvider>
    </RouterProvider>
  );
  render(strict ? <StrictMode>{tree}</StrictMode> : tree);
}

/** The Hud alone beneath the real providers (as Frame lays them), with a button outside it that remounts the Hud while the PlayProvider, and so `handOpen`, stays. */
function RemountHud() {
  const [n, setN] = useState(0);
  return <><button type="button" onClick={() => setN((v) => v + 1)}>remount hud</button><Hud key={n} /></>;
}
function setupHud(strict: boolean) {
  const { kayfa, api } = world();
  const tree = (
    <RouterProvider>
      <KayfaProvider value={kayfa}>
        <PlayerProvider api={api}>
          <TipsProvider><OpenThreadProvider><PlayProvider><RemountHud /></PlayProvider></OpenThreadProvider></TipsProvider>
        </PlayerProvider>
      </KayfaProvider>
    </RouterProvider>
  );
  render(strict ? <StrictMode>{tree}</StrictMode> : tree);
}

const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 20)); });
const sounded = async () => { await settle(); return heard(); };
const handButton = () => screen.findByRole('button', { name: /^Hand, 3 postcards/u });
const STICK = /^Stick Around, Sweet, Cast, common postcard/u;
const card = (name: RegExp) => within(screen.getByRole('dialog', { name: 'Your hand' })).getByRole('button', { name });

beforeEach(() => { localStorage.clear(); sessionStorage.clear(); forgetBoard(); heard(); window.history.replaceState(null, '', '/'); });
afterEach(async () => { cleanup(); document.documentElement.removeAttribute('data-kb-motion'); document.documentElement.removeAttribute('data-kb-text-size'); await new Promise((r) => setTimeout(r, 20)); heard(); });

describe('the signed-in HUD warms the pane\'s cues', () => {
  test('with Interface sounds on, pane.open and pane.close are warmed in every feel the map names', async () => {
    warmed();
    resetSound({ makeContext: () => { throw new Error('no context'); }, fetchBytes: async () => new ArrayBuffer(8), now: () => 0 });
    setSoundPreference({ gameSound: 'off', gameVolume: 100, interfaceSound: 'on', interfaceVolume: 100, captions: 'all' });
    try {
      setup();
      await handButton();
      await settle();
      const got = new Set(warmed());
      for (const cue of ['pane.open', 'pane.close']) for (const key of [cue, `${cue}:smooth`, `${cue}:snappy`, `${cue}:still`]) expect(got.has(key), key).toBe(true);
    } finally { resetSound(); }
  });
});

describe.each([['full', 'smooth'], ['reduce', 'still']] as const)('the hand\'s sounds at %s motion (feel: %s)', (motion, variant) => {
  beforeEach(() => { document.documentElement.setAttribute('data-kb-motion', motion); });
  const open = [`pane.open:${variant}`];
  const close = [`pane.close:${variant}`];

  test.each([[false], [true]])('the hand button opens it with pane.open once and closes it with pane.close once (StrictMode %s)', async (strict) => {
    setup(<p>page</p>, strict);
    const hand = await handButton();
    await sounded();
    heard();
    await userEvent.click(hand);
    expect(await sounded()).toEqual(open);
    await userEvent.click(hand);
    expect(await sounded()).toEqual(close);
  });
  test('the hand button\'s key opens it with pane.open once', async () => {
    setup();
    (await handButton()).focus();
    heard();
    await userEvent.keyboard('{Enter}');
    expect(await sounded()).toEqual(open);
  });
  test('Esc closes it with pane.close once', async () => {
    setup();
    await userEvent.click(await handButton());
    await sounded();
    await userEvent.keyboard('{Escape}');
    expect(await sounded()).toEqual(close);
  });
  test('a card picked sounds its arming (its flavor) and then closes the hand with pane.close, once each', async () => {
    setup();
    await userEvent.click(await handButton());
    await sounded();
    await userEvent.click(card(STICK));
    expect(await sounded()).toEqual(['card.arm:sweet', ...close]);
  });
  test('the armed card pressed in the open hand sounds card.disarm and no pane cue', async () => {
    setup();
    await userEvent.click(await handButton());
    await userEvent.click(card(STICK));
    await sounded();
    await userEvent.click(await handButton());
    expect(await sounded()).toEqual(open);
    await userEvent.click(card(/^Stick Around, Sweet, /u));
    expect(await sounded()).toEqual(['card.disarm']);
  });
  test('Esc with a card armed and the hand closed sounds card.disarm', async () => {
    setup();
    await userEvent.click(await handButton());
    await userEvent.click(card(STICK));
    await sounded();
    await userEvent.keyboard('{Escape}');
    expect(await sounded()).toEqual(['card.disarm']);
  });
  test('a press on the backdrop closes it with pane.close once', async () => {
    setup();
    await userEvent.click(await handButton());
    await sounded();
    fireEvent.pointerDown(document.querySelector('.kb-hand-backdrop')!, { button: 0 });
    expect(await sounded()).toEqual(close);
  });
});

describe('the hand\'s sounds, the rest', () => {
  test('on the Phone board the hand button that says Armed sounds card.disarm', async () => {
    document.documentElement.setAttribute('data-kb-motion', 'full');
    document.documentElement.setAttribute('data-kb-text-size', '150');
    setup();
    await userEvent.click(await handButton());
    /* A press with no pointer acts on the card whether or not it is in the middle of the phone's sheet. */
    fireEvent.click(card(STICK), { detail: 0 });
    await sounded();
    await userEvent.click(await screen.findByRole('button', { name: /^Armed · Stick Around/u }));
    expect(await sounded()).toEqual(['card.disarm']);
  });
  test('a page that mounts with the hand closed sounds nothing', async () => {
    document.documentElement.setAttribute('data-kb-motion', 'full');
    setup(<p>page</p>, true);
    await handButton();
    expect(await sounded()).toEqual([]);
  });
  test.each([[false], [true]])('a HUD that mounts with the hand already open sounds nothing (StrictMode %s)', async (strict) => {
    document.documentElement.setAttribute('data-kb-motion', 'full');
    setupHud(strict);
    await userEvent.click(await handButton());
    expect(await sounded()).toEqual(['pane.open:smooth']);
    await userEvent.click(screen.getByRole('button', { name: 'remount hud' }));
    expect(screen.getByRole('dialog', { name: 'Your hand' })).toBeTruthy();
    expect(await sounded()).toEqual([]);
  });
  test('with a map that names no pane.open the hand is silent and nothing throws', async () => {
    document.documentElement.setAttribute('data-kb-motion', 'full');
    setup(<p>page</p>, false, { 'dialog.open:smooth': 'dialog.open:smooth' });
    await userEvent.click(await handButton());
    await userEvent.keyboard('{Escape}');
    expect(await sounded()).toEqual([]);
  });
});
