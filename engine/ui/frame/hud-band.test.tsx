/**
 * The HUD's band (--kb-hud-band): the HUD's measured height less the tab's (TAB times the HUD's zoom), in px, rounded up, set
 * on the root beside --kb-hud-measured and removed where it is. With no tab it is the measured height. The windowed page's foot
 * clears the band, not the tab, which stands over empty glass.
 */
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { KayfaApi, MyCharacter } from '../data/api.ts';
import { KayfaProvider, type Kayfa } from '../context.tsx';
import { PlayerProvider } from '../player.tsx';
import { RouterProvider } from '../router.tsx';
import { testGlass } from '../test-world.tsx';
import { forgetBoard } from '../glass/back.ts';
import { ENGINE_DEFAULT_PRONOUNS } from '../../rules/pronouns.ts';
import { Frame } from './Frame.tsx';

const mine = (id: string, name: string): MyCharacter => ({
  id, name, pronouns: ENGINE_DEFAULT_PRONOUNS, class: 'heel', classSince: '2026-10-01T00:00:00Z', classShownAt: null, classDueAt: null, turnOpensAt: null, debutedAt: '2026-10-01T00:00:00Z',
  retiredAt: null, pendingTurn: null, presenceHidden: false,
});

function setup() {
  const api = {
    now: () => Date.now(),
    session: async () => ({ signedIn: true, account: 'acc' }),
    onSession: () => () => {},
    myCharacters: async () => [mine('a', 'Pipewrench')],
    wallet: async () => ({ balance: 240, cap: 600 }),
    myCards: async () => [],
    estimate: async () => ({ entries: [], lines: [], asOf: null, freshAfter: null }),
    characters: vi.fn(async () => []),
    boards: async () => [{ id: 'g', slug: 'general', name: 'General' }],
    nextSettlementAt: async () => '2026-10-31T08:17:00Z',
    jobStatus: async () => [],
    preferences: async () => ({ tips: 'off', tipsSeen: [] }),
    alertsUnread: async () => 0,
    subscribeAccount: () => () => {},
    subscribeReach: () => () => {},
    actsById: async () => [],
    thread: async () => null,
    suggest: vi.fn(async () => ({ threads: [], characters: [], boards: [] })),
  } as unknown as KayfaApi;
  const kayfa = {
    api,
    instance: { cards: [], settings: { economy: {} }, classes: [{ key: 'heel', name: 'Heel' }] },
    ui: { glass: testGlass, licensing: { source: 'https://example.com/source', terms: 'T', credits: [] }, copy: { siteName: 'Divided World', siteTagline: 'dw.gripe', shopName: 'The Vending Machine', badges: [['Game', 'On'], ['Masks', 'On'], ['Kilter', 'Off']] }, cards: [], frontDoor: { prompt: { title: 'Who will you play as?', line: 'A test game, played in masks.' } } },
    settings: { walletCap: 600, registrationMode: 'invite' },
  } as unknown as Kayfa;
  return render(
    <RouterProvider>
      <KayfaProvider value={kayfa}>
        <PlayerProvider api={api}>
          <Frame><p>page</p></Frame>
        </PlayerProvider>
      </KayfaProvider>
    </RouterProvider>,
  );
}

const style = (name: string) => document.documentElement.style.getPropertyValue(name);
const hud = () => screen.findByRole('region', { name: 'Game HUD' });
let hudHeight = 190;
let auraWidth = 0;
let tell: () => void = () => {};

beforeEach(() => {
  hudHeight = 190;
  auraWidth = 0;
  const told: (() => void)[] = [];
  tell = () => told.forEach((cb) => cb());
  vi.stubGlobal('ResizeObserver', class { constructor(cb: () => void) { told.push(cb); } observe() {} unobserve() {} disconnect() {} });
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    if (this.classList.contains('kb-hud-aura')) return { left: 450, width: auraWidth, top: 0, height: 100, bottom: 100, right: 450 + auraWidth } as DOMRect;
    if (this.classList.contains('kb-hud')) return { left: 0, width: 1296, top: 0, height: hudHeight, bottom: hudHeight, right: 1296 } as DOMRect;
    return { left: 0, width: 0, top: 0, height: 0, bottom: 0, right: 0 } as DOMRect;
  });
  /* The HUD is drawn at zoom 2 here, so the tab (24 of the HUD's own px) is 48px of the window's. */
  Object.defineProperty(HTMLElement.prototype, 'currentCSSZoom', { configurable: true, get: () => 2 });
  window.history.replaceState(null, '', '/');
  forgetBoard();
});
afterEach(() => {
  cleanup();
  delete (HTMLElement.prototype as { currentCSSZoom?: number }).currentCSSZoom;
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('the HUD band', () => {
  test('is the HUD\'s height less the tab\'s (24 times the zoom), rounded up, where the HUD has a tab', async () => {
    auraWidth = 400;
    setup();
    await hud();
    act(() => tell());
    expect(style('--kb-hud-measured')).toBe('190px');
    expect(style('--kb-hud-band')).toBe('142px');
    hudHeight = 100.4;
    act(() => tell());
    expect(style('--kb-hud-measured')).toBe('101px');
    expect(style('--kb-hud-band')).toBe('53px');
  });

  test('is the measured height where there is no tab', async () => {
    setup();
    await hud();
    act(() => tell());
    expect(style('--kb-hud-measured')).toBe('190px');
    expect(style('--kb-hud-band')).toBe('190px');
  });

  test('is removed where the measured height is', async () => {
    auraWidth = 400;
    const { unmount } = setup();
    await hud();
    act(() => tell());
    expect(style('--kb-hud-band')).not.toBe('');
    unmount();
    expect(style('--kb-hud-measured')).toBe('');
    expect(style('--kb-hud-band')).toBe('');
  });
});
