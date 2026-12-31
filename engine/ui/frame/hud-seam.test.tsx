/**
 * The HUD's seam (the glass look plan, Task 5): one Seam along the HUD's top edge, parked on the aura tab (it registers nothing with the light), its
 * hot spot at the aura tab's middle as a share of the HUD's width, and none of the old polyline classes. Rects are mocked; jsdom draws none.
 */
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { Character, KayfaApi, MyCharacter } from '../data/api.ts';
import { KayfaProvider, type Kayfa } from '../context.tsx';
import { PlayerProvider } from '../player.tsx';
import { RouterProvider } from '../router.tsx';
import { testGlass } from '../test-world.tsx';
import { forgetBoard } from '../glass/back.ts';
import { light } from '../glass/light.ts';
import { Frame } from './Frame.tsx';
import { seamPoints } from './Hud.tsx';
import { ENGINE_DEFAULT_PRONOUNS } from '../../rules/pronouns.ts';

const mine = (id: string, name: string, cls: string): MyCharacter => ({
  id, name, pronouns: ENGINE_DEFAULT_PRONOUNS, class: cls, classSince: '2026-10-01T00:00:00Z', classShownAt: null, classDueAt: null, turnOpensAt: null, debutedAt: '2026-10-01T00:00:00Z',
  retiredAt: null, pendingTurn: null, presenceHidden: false,
});

function setup(faces: (ids: readonly string[]) => Promise<readonly Character[]> = async () => [], over: Partial<Record<keyof KayfaApi, unknown>> = {}) {
  const api = {
    now: () => Date.now(),
    jobStatus: async () => [],
    session: async () => ({ signedIn: true, account: 'acc', bar: null, conductAccepted: true }),
    onSession: () => () => {},
    myCharacters: async () => [mine('a', 'Pipewrench', 'heel'), mine('b', 'Mrs. Hooligan', 'face'), mine('c', 'Gutterball', 'heel')],
    wallet: async () => ({ balance: 240, cap: 600 }),
    myCards: async () => [],
    estimate: async () => ({ entries: [], lines: [], asOf: null, freshAfter: null }),
    characters: vi.fn(faces),
    boards: async () => [],
    nextSettlementAt: async () => '2026-10-31T08:17:00Z',
    preferences: async () => ({ tips: 'off', tipsSeen: [] }),
    alertsUnread: async () => 0,
    subscribeAccount: () => () => {},
    subscribeReach: () => () => {},
    actsById: async () => [],
    thread: async () => null,
    ...over,
  } as unknown as KayfaApi;
  const kayfa = {
    api,
    instance: { cards: [], settings: { economy: {} }, classes: [{ key: 'face', name: 'Face' }, { key: 'heel', name: 'Heel' }] },
    ui: { glass: testGlass, licensing: { source: 'https://example.com/source', terms: 'T', credits: [] }, copy: { siteName: 'Divided World', siteTagline: 'dw.gripe', shopName: 'The Vending Machine', badges: [] }, cards: [], frontDoor: { prompt: { title: 'Who will you play as?', line: 'A test game.' } } },
    settings: { walletCap: 600, registrationMode: 'invite' },
  } as unknown as Kayfa;
  const view = render(
    <RouterProvider>
      <KayfaProvider value={kayfa}>
        <PlayerProvider api={api}><Frame><p>page</p></Frame></PlayerProvider>
      </KayfaProvider>
    </RouterProvider>,
  );
  return { ...view, api };
}


const rect = (left: number, width: number) => ({ x: left, y: 0, left, top: 0, right: left + width, bottom: 40, width, height: 40, toJSON: () => ({}) }) as DOMRect;

beforeEach(() => { localStorage.clear(); sessionStorage.clear(); forgetBoard(); window.history.replaceState(null, '', '/'); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('the HUD\'s seam', () => {
  test('is one parked Seam, hot at the aura tab\'s middle over the HUD\'s width, and the old polyline classes are gone', async () => {
    vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      if (this.matches('section[aria-label="Game HUD"]')) return rect(0, 1000);
      if (this.matches('.kb-hud-aura')) return rect(100, 100);
      if (this.matches('svg.kb-glass-seam')) return rect(0, 1000);
      return rect(0, 0);
    });
    const registered = vi.spyOn(light, 'register');
    setup();
    await screen.findByRole('combobox', { name: 'Swap mask' });
    const hud = screen.getByRole('region', { name: 'Game HUD' });
    await waitFor(() => expect(hud.style.getPropertyValue('--tab-b')).not.toBe(''));
    const seams = hud.querySelectorAll('.kb-glass-seam');
    expect(seams).toHaveLength(1);
    expect(seams[0]).toHaveClass('kb-hud-seam');
    expect(registered.mock.calls.filter(([el]) => el === seams[0])).toEqual([]);
    /* The aura tab's middle is 150px of 1000: the hot stop's offset, the stops either side of it a tenth away. */
    const offsets = Array.from(seams[0]!.querySelectorAll('linearGradient')[0]!.querySelectorAll('stop')).map((s) => Number(s.getAttribute('offset')));
    expect(offsets[3]).toBeCloseTo(0.15, 3);
    expect(offsets[2]).toBeCloseTo(0.05, 3);
    for (const old of ['.kb-glass-seam-glow', '.kb-glass-seam-core']) expect(hud.querySelector(old)).toBeNull();
    expect(hud.querySelectorAll('svg polyline')).toHaveLength(2);
  });

  test('is drawn along the tab\'s own points, its height the one the HUD writes as --tab-h (the stylesheets read the same custom property)', async () => {
    vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      if (this.matches('section[aria-label="Game HUD"]')) return rect(0, 1000);
      if (this.matches('.kb-hud-aura')) return rect(100, 100);
      return rect(0, 0);
    });
    setup();
    await screen.findByRole('combobox', { name: 'Swap mask' });
    const hud = screen.getByRole('region', { name: 'Game HUD' });
    await waitFor(() => expect(hud.style.getPropertyValue('--tab-b')).not.toBe(''));
    const px = (v: string) => parseFloat(hud.style.getPropertyValue(v));
    const h = px('--tab-h');
    expect(h).toBeGreaterThan(0);
    const [a, b, c, d] = ['--tab-a', '--tab-b', '--tab-c', '--tab-d'].map(px);
    const points = hud.querySelector('polyline.kb-glass-seam-line')?.getAttribute('points');
    expect(points).toBe(`0,${h + 6} ${a},${h + 6} ${b},6 ${c},6 ${d},${h + 6} 10000,${h + 6}`);
  });

  test('with no tab, the Phone board\'s seam is flat along the glass\'s top edge, and the Main board\'s keeps the tab\'s foot', () => {
    expect(seamPoints(null, false)).toBe('0,1 10000,1');
    expect(seamPoints(null, true)).toBe('0,30 10000,30');
    expect(seamPoints([10, 38, 200, 228], false)).toBe('0,30 10,30 38,6 200,6 228,30 10000,30');
  });

  test('an aura that loses its width drops the tab it had, so no stale points cut the glass or draw the seam', async () => {
    const watchers: (() => void)[] = [];
    vi.stubGlobal('ResizeObserver', class { constructor(cb: () => void) { watchers.push(cb); } observe() {} unobserve() {} disconnect() {} });
    let auraWidth = 100;
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      if (this.matches('section[aria-label="Game HUD"]')) return rect(0, 1000);
      if (this.matches('.kb-hud-aura')) return rect(100, auraWidth);
      return rect(0, 0);
    });
    setup();
    await screen.findByRole('combobox', { name: 'Swap mask' });
    const hud = screen.getByRole('region', { name: 'Game HUD' });
    await waitFor(() => expect(hud.style.getPropertyValue('--tab-b')).not.toBe(''));
    auraWidth = 0;
    act(() => { for (const w of watchers) w(); });
    await waitFor(() => expect(hud.style.getPropertyValue('--tab-b')).toBe(''));
    expect(hud.style.getPropertyValue('--tab-h')).not.toBe('');
  });
});

/*
 * The HUD with no aura (#1669): signed in on the Phone board with no wallet read (its characters loading, or failed to load) it is a plain band, which it
 * says as `data-kb-aura="none"` for the stylesheet to key on (frame.css). With a wallet, on the Main board, or signed out, it says nothing.
 */
describe('the HUD with no aura', () => {
  /* 150% text draws the Phone board in jsdom's window, as hand-modal.test.tsx does. */
  const phone = () => document.documentElement.setAttribute('data-kb-text-size', '150');
  const never = () => new Promise(() => {});
  afterEach(() => { document.documentElement.removeAttribute('data-kb-text-size'); });

  test('on the Phone board, signed in with no wallet yet, the HUD is a plain band', async () => {
    phone();
    setup(undefined, { myCharacters: never, wallet: never });
    const hud = await screen.findByRole('region', { name: 'Game HUD' });
    await waitFor(() => expect(hud).toHaveAttribute('data-kb-aura', 'none'));
  });

  test('on the Phone board with its wallet read, the HUD stands its aura in the tab', async () => {
    phone();
    setup();
    const hud = await screen.findByRole('region', { name: 'Game HUD' });
    /* The wallet is read once its orbs are drawn in the aura. */
    await waitFor(() => expect(hud.querySelector('.kb-hud-aura .kb-orbs')).not.toBeNull());
    expect(hud).not.toHaveAttribute('data-kb-aura');
  });

  test('on the Main board, with no wallet yet, the HUD keeps its own layout', async () => {
    setup(undefined, { myCharacters: never, wallet: never });
    const hud = await screen.findByRole('region', { name: 'Game HUD' });
    await waitFor(() => expect(document.documentElement.getAttribute('data-kb-layout') ?? 'main').not.toBe('phone'));
    expect(hud).not.toHaveAttribute('data-kb-aura');
  });

  test('on the Phone board, signed out, the HUD is the door and not a plain band', async () => {
    phone();
    setup(undefined, { session: async () => ({ signedIn: false, account: null, bar: null, conductAccepted: true }), myCharacters: never, wallet: never });
    const hud = await screen.findByRole('region', { name: 'Game HUD' });
    await screen.findAllByRole('link', { name: /sign in/iu });
    expect(hud).not.toHaveAttribute('data-kb-aura');
  });
});
