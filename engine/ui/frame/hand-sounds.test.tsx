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


function world(cues: Readonly<Record<string, string>> = CUE_WORLD.glassSounds.cues, sealedPacks: unknown[] = []) {
  const api = {
    now: () => Date.now(),
    jobStatus: async () => [],
    session: async () => ({ signedIn: true, account: 'acc', bar: null, conductAccepted: true }),
    onSession: () => () => {},
    myCharacters: async () => [mine('a', 'Pipewrench')],
    wallet: async () => ({ balance: 240, cap: 600 }),
    myCards: async () => HELD,
    sealedPacks: async () => sealedPacks,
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
      packs: [{ key: 'starter', contents: ['whoops', 'stick-around'] }],
      settings: { economy: { 'whoops.price': 100, 'stick.price': 100 } },
      classes: [{ key: 'face', name: 'Face' }, { key: 'heel', name: 'Heel' }],
    },
    ui: { glass: testGlass, sounds: CUE_WORLD.sounds, glassSounds: { cues }, licensing: { source: 'https://example.com/source', terms: 'T', credits: [] }, copy: { siteName: 'Divided World', siteTagline: 'dw.gripe', shopName: 'The Vending Machine', badges: [] }, cards: [], frontDoor: { prompt: { title: 'Who will you play as?', line: 'A test game.' } } },
    settings: { walletCap: 600, registrationMode: 'invite' },
  } as unknown as Kayfa;
  return { api, kayfa };
}

function setup(page = <p>page</p>, strict = false, cues: Readonly<Record<string, string>> = CUE_WORLD.glassSounds.cues, sealedPacks: unknown[] = []) {
  const { kayfa, api } = world(cues, sealedPacks);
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

/* The deal's ticks are dropped by design when their timer fires more than 60ms after its time (`FILL_LATE_MS`), so a test that hears them cannot wait on a real clock that a loaded machine
 * stretches. `handButton` finds the button on the real clock (a `findBy` polls with timers), then puts the test on the fake one, from before the first press: the time between the drawer's
 * effect starting its chain and each timer firing is exactly what was scheduled, and `settle` moves it. A test that never asks for the hand button stays on the real clock. */
const user = () => userEvent.setup({ advanceTimers: (ms) => { if (vi.isFakeTimers()) vi.advanceTimersByTime(ms); } });
const settle = (ms = 20) => act(async () => { if (vi.isFakeTimers()) await vi.advanceTimersByTimeAsync(ms); else await new Promise((r) => setTimeout(r, ms)); });
const sounded = async (ms = 20) => { await settle(ms); return heard(); };
/** The time a deal or a gather of the two kinds held takes to tick, with room to spare (the stagger is under 500ms). */
const DEAL_MS = 700;
const TICKS = ['fill.text:0', 'fill.text:1'];
/* Testing Library only knows jest's fake timers: it drains its async wrapper with a `setTimeout(0)` that it advances only where a `jest` global answers, so vitest's clock is named to it. */
const onFakeClock = <T,>(found: Promise<T>) => found.then((el) => { vi.useFakeTimers(); vi.stubGlobal('jest', { advanceTimersByTime: (ms: number) => vi.advanceTimersByTime(ms) }); return el; });
const handButton = () => onFakeClock(screen.findByRole('button', { name: /^Hand, 3 postcards/u }));
const STICK = /^Stick Around, Sweet, Cast, common postcard/u;
const card = (name: RegExp) => within(screen.getByRole('dialog', { name: 'Your hand' })).getByRole('button', { name });

beforeEach(() => { localStorage.clear(); sessionStorage.clear(); forgetBoard(); heard(); window.history.replaceState(null, '', '/'); });
afterEach(async () => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); document.documentElement.removeAttribute('data-kb-motion'); document.documentElement.removeAttribute('data-kb-text-size'); await new Promise((r) => setTimeout(r, 20)); heard(); });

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
  /* At full motion the cards are dealt and gathered, and each ticks as it goes; at reduced motion they are there at once and nothing ticks. */
  const ticks = motion === 'full' ? TICKS : [];
  const wait = motion === 'full' ? DEAL_MS : 20;
  const open = [`pane.open:${variant}`, ...ticks];
  const close = [`pane.close:${variant}`, ...ticks];

  test.each([[false], [true]])('the hand button opens it with pane.open once and closes it with pane.close once (StrictMode %s)', async (strict) => {
    setup(<p>page</p>, strict);
    const hand = await handButton();
    await sounded(wait);
    heard();
    await user().click(hand);
    expect(await sounded(wait)).toEqual(open);
    await user().click(hand);
    expect(await sounded(wait)).toEqual(close);
  });
  test('the hand button\'s key opens it with pane.open once', async () => {
    setup();
    (await handButton()).focus();
    heard();
    await user().keyboard('{Enter}');
    expect(await sounded(wait)).toEqual(open);
  });
  test('Esc closes it with pane.close once', async () => {
    setup();
    await user().click(await handButton());
    await sounded(wait);
    await user().keyboard('{Escape}');
    expect(await sounded(wait)).toEqual(close);
  });
  test('a card picked sounds its arming (its flavor) and then closes the hand with pane.close, once each', async () => {
    setup();
    await user().click(await handButton());
    await sounded(wait);
    await user().click(card(STICK));
    expect(await sounded(wait)).toEqual(['card.arm:sweet', ...close]);
  });
  test('the armed card pressed in the open hand sounds card.disarm and no pane cue', async () => {
    setup();
    await user().click(await handButton());
    await user().click(card(STICK));
    await sounded(wait);
    await user().click(await handButton());
    expect(await sounded(wait)).toEqual(open);
    await user().click(card(/^Stick Around, Sweet, /u));
    expect(await sounded(wait)).toEqual(['card.disarm']);
  });
  test('Esc with a card armed and the hand closed sounds card.disarm', async () => {
    setup();
    await user().click(await handButton());
    await user().click(card(STICK));
    await sounded(wait);
    await user().keyboard('{Escape}');
    expect(await sounded(wait)).toEqual(['card.disarm']);
  });
  test('a press on the backdrop closes it with pane.close once', async () => {
    setup();
    await user().click(await handButton());
    await sounded(wait);
    fireEvent.pointerDown(document.querySelector('.kb-hand-backdrop')!, { button: 0 });
    expect(await sounded(wait)).toEqual(close);
  });
});

describe('the hand\'s sounds, the rest', () => {
  test('on the Phone board the hand button that says Armed sounds card.disarm', async () => {
    document.documentElement.setAttribute('data-kb-motion', 'full');
    document.documentElement.setAttribute('data-kb-text-size', '150');
    setup();
    await user().click(await handButton());
    /* A press with no pointer acts on the card whether or not it is in the middle of the phone's sheet. */
    fireEvent.click(card(STICK), { detail: 0 });
    /* The hand closes as the card is armed, and its gather ticks are heard out here so none lands on the press below. */
    await sounded(DEAL_MS);
    await user().click(await screen.findByRole('button', { name: /^Armed · Stick Around/u }));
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
    await user().click(await handButton());
    expect(await sounded(DEAL_MS)).toEqual(['pane.open:smooth', ...TICKS]);
    await user().click(screen.getByRole('button', { name: 'remount hud' }));
    expect(screen.getByRole('dialog', { name: 'Your hand' })).toBeTruthy();
    expect(await sounded()).toEqual([]);
  });
  test('with a map that names no pane.open the hand is silent and nothing throws', async () => {
    document.documentElement.setAttribute('data-kb-motion', 'full');
    setup(<p>page</p>, false, { 'dialog.open:smooth': 'dialog.open:smooth' });
    await user().click(await handButton());
    await user().keyboard('{Escape}');
    expect(await sounded()).toEqual([]);
  });
});

describe('the deal\'s ticks, how they are started and ended', () => {
  beforeEach(() => { document.documentElement.setAttribute('data-kb-motion', 'full'); });
  /* A press is followed by the instant it lands in, on the fake clock: the opening's first tick is due then, and the next beat (30ms) is not. */
  const press = (el: HTMLElement) => act(async () => { fireEvent.click(el); await vi.advanceTimersByTimeAsync(0); });

  test('a close begun before the opening\'s ticks are done ends them and starts its own', async () => {
    setup();
    const hand = await handButton();
    await sounded(DEAL_MS);
    /* Both presses land within the first beat, so the opening's second tick (30ms) is still pending when the close begins: it never sounds, and the close's own two do. */
    await press(hand);
    await press(hand);
    expect(await sounded(DEAL_MS)).toEqual(['pane.open:smooth', 'fill.text:0', 'pane.close:smooth', ...TICKS]);
  });
  test('an unmount ends the ticks that are still pending', async () => {
    setup();
    const hand = await handButton();
    await sounded(DEAL_MS);
    await press(hand);
    cleanup();
    /* The opening's first tick is at 0ms and had sounded by the unmount; the second, 30ms later, never does. */
    expect(await sounded(DEAL_MS)).toEqual(['pane.open:smooth', 'fill.text:0']);
  });
  test('a sealed pack in the hand ticks as a card does', async () => {
    setup(<p>page</p>, false, CUE_WORLD.glassSounds.cues, [{ pack: 'p0', kind: 'starter', at: '2026-11-18T00:00:00Z' }]);
    await user().click(await onFakeClock(screen.findByRole('button', { name: /^Hand, 3 postcards, 1 sealed pack/u })));
    expect(await sounded(DEAL_MS)).toEqual(['pane.open:smooth', ...TICKS, 'fill.text:2']);
  });
  test('the Phone board ticks for the cards in view alone', async () => {
    document.documentElement.setAttribute('data-kb-text-size', '150');
    const rect = (left: number, right: number) => ({ left, right, top: 0, bottom: 10, width: right - left, height: 10, x: left, y: 0, toJSON: () => ({}) }) as DOMRect;
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      if (this.matches('ul.kb-hand-cards')) return rect(0, 100);
      if (this.matches('li.kb-hand-card')) return this === this.parentElement!.querySelector('li.kb-hand-card') ? rect(10, 50) : rect(200, 240);
      return rect(0, 0);
    });
    try {
      setup();
      await user().click(await handButton());
      expect(await sounded(DEAL_MS)).toEqual(['pane.open:smooth', 'fill.text:0']);
    } finally { vi.restoreAllMocks(); }
  });
  test('a page that mounts with the hand open ticks nothing, in StrictMode too', async () => {
    setupHud(true);
    await user().click(await handButton());
    await sounded(DEAL_MS);
    await user().click(screen.getByRole('button', { name: 'remount hud' }));
    expect(screen.getByRole('dialog', { name: 'Your hand' })).toBeTruthy();
    expect(await sounded(DEAL_MS)).toEqual([]);
  });
});
