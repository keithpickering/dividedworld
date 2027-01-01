/**
 * What the HUD publishes and draws where it is the side HUD's rail (docs/plans/2026-12-30-landscape-phone-plan.md, Task 2): the
 * rail's width as `--kb-hud-side`; a height of nothing for what clears the HUD's foot, or the late settlement's note's; the tab
 * down the rail's right edge, from 14px above the aura to 14px below; and all of it put back where the window stands upright.
 */
import { act, cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { KayfaApi, MyCharacter } from '../data/api.ts';
import { KayfaProvider, type Kayfa } from '../context.tsx';
import { PlayerProvider } from '../player.tsx';
import { RouterProvider } from '../router.tsx';
import { testGlass } from '../test-world.tsx';
import { forgetBoard } from '../glass/back.ts';
import { ENGINE_DEFAULT_PRONOUNS } from '../../rules/pronouns.ts';
import { Frame } from './Frame.tsx';
import { seamPoints } from './Hud.tsx';

const mine = (id: string, name: string): MyCharacter => ({
  id, name, pronouns: ENGINE_DEFAULT_PRONOUNS, class: 'heel', classSince: '2026-10-01T00:00:00Z', classShownAt: null, classDueAt: null, turnOpensAt: null, debutedAt: '2026-10-01T00:00:00Z',
  retiredAt: null, pendingTurn: null, presenceHidden: false,
});

let settled = '';
function setup(signedIn = true) {
  const api = {
    now: () => Date.now(),
    session: async () => (signedIn ? { signedIn: true, account: 'acc', bar: null, conductAccepted: true } : { signedIn: false, account: null, bar: null, conductAccepted: false }),
    onSession: () => () => {},
    myCharacters: async () => (signedIn ? [mine('a', 'Pipewrench')] : []),
    wallet: async () => ({ balance: 240, cap: 600 }),
    myCards: async () => [],
    estimate: async () => ({ entries: [], lines: [], asOf: null, freshAfter: null }),
    characters: vi.fn(async () => []),
    boards: async () => [{ id: 'g', slug: 'general', name: 'General' }],
    nextSettlementAt: async () => '2026-10-31T08:17:00Z',
    jobStatus: async () => [{ job: 'kayfabb-settle', schedule: '0 * * * *', active: true, firstSeen: '2026-10-01T00:00:00Z', lastOkAt: settled, grace: null }],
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
    ui: { glass: testGlass, licensing: { source: 'https://example.com/source', terms: 'T', credits: [] }, copy: { siteName: 'Divided World', siteTagline: 'dw.gripe', shopName: 'The Vending Machine', badges: [] }, cards: [], frontDoor: { prompt: { title: 'Who will you play as?', line: 'A test game.' } } },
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

const root = document.documentElement;
const style = (name: string) => root.style.getPropertyValue(name);
const region = () => screen.findByRole('region', { name: 'Game HUD' });
/** The signed-in HUD. Its region stands as the signed-out door until the session answers, so what is waited for is the hand button, which the door has not. */
const hud = async () => {
  await screen.findByRole('button', { name: /^Hand,/u });
  return region();
};
const section = () => document.querySelector<HTMLElement>('.kb-hud')!;
let tell: () => void = () => {};
const at = { railTop: 0, railWidth: 120, auraTop: 100, auraHeight: 92, pinnedTop: 270, pinnedHeight: 120, note: 41.5 };
const box = (left: number, top: number, width: number, height: number) => ({ left, top, width, height, right: left + width, bottom: top + height }) as DOMRect;
function win(width: number, height: number) {
  vi.stubGlobal('innerWidth', width);
  vi.stubGlobal('innerHeight', height);
}
const resize = (width: number, height: number) => act(async () => { win(width, height); globalThis.dispatchEvent(new Event('resize')); });

beforeEach(() => {
  Object.assign(at, { railTop: 0, railWidth: 120, auraTop: 100, auraHeight: 92, pinnedTop: 270, pinnedHeight: 120, note: 41.5 });
  settled = new Date().toISOString();
  win(844, 390);
  const told = new Set<() => void>();
  tell = () => told.forEach((cb) => cb());
  vi.stubGlobal('ResizeObserver', class { readonly cb: () => void; constructor(cb: () => void) { this.cb = cb; told.add(cb); } observe() {} unobserve() {} disconnect() { told.delete(this.cb); } });
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    const rail = root.getAttribute('data-kb-hud') === 'side';
    if (this.classList.contains('kb-hud-late')) return box(120, 0, 724, at.note);
    if (this.classList.contains('kb-hud-aura')) return rail ? box(8, at.auraTop, 104, at.auraHeight) : box(450, 0, 400, 100);
    if (this.classList.contains('kb-hud-side') || this.classList.contains('kb-button-row')) return box(0, at.pinnedTop, 120, at.pinnedHeight);
    if (this.classList.contains('kb-hud') || this.classList.contains('kb-hud-glass')) return rail ? box(0, at.railTop, at.railWidth, 390) : box(0, 0, 844, 190);
    return box(0, 0, 0, 0);
  });
  window.history.replaceState(null, '', '/');
  forgetBoard();
});
afterEach(() => {
  cleanup();
  root.removeAttribute('data-kb-motion');
  root.removeAttribute('data-kb-motion-feel');
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const tab = () => ['a', 'b', 'c', 'd'].map((k) => section().style.getPropertyValue(`--tab-${k}`));

describe('the rail publishes', () => {
  test('its width, and no height for what stands on the HUD', async () => {
    setup();
    await hud();
    await act(async () => tell());
    expect(style('--kb-hud-side')).toBe('120px');
    expect(style('--kb-hud-measured')).toBe('0px');
    expect(style('--kb-hud-bar-measured')).toBe('0px');
    expect(style('--kb-hud-band')).toBe('0px');
    expect(section().style.getPropertyValue('--kb-hud-pinned')).toBe('120px');
    at.railWidth = 168;
    await act(async () => tell());
    expect(style('--kb-hud-side')).toBe('168px');
  });

  test('the late note\'s height, rounded up, for all three, as soon as the note arrives', async () => {
    settled = new Date(Date.now() - 3 * 86_400_000).toISOString();
    setup();
    await within(await hud()).findByRole('note');
    await act(async () => { await Promise.resolve(); });
    expect(style('--kb-hud-measured')).toBe('42px');
    expect(style('--kb-hud-bar-measured')).toBe('42px');
    expect(style('--kb-hud-band')).toBe('42px');
  });

  test('the tab down the right edge, from 14px above the aura to 14px below, stopping at the pinned part', async () => {
    setup();
    await hud();
    await act(async () => tell());
    expect(tab()).toEqual(['86px', '98px', '194px', '206px']);
    at.auraTop = 240;
    at.auraHeight = 40;
    await act(async () => tell());
    expect(tab()).toEqual(['226px', '238px', '258px', '270px']);
    at.auraTop = 265;
    await act(async () => tell());
    expect(tab()).toEqual(['', '', '', '']);
    at.auraTop = 100;
    at.auraHeight = 0;
    await act(async () => tell());
    expect(tab()).toEqual(['', '', '', '']);
  });

  test('the late note takes a tab stop only while it scrolls', async () => {
    settled = new Date(Date.now() - 3 * 86_400_000).toISOString();
    setup();
    const note = await within(await hud()).findByRole('note');
    const heights = vi.spyOn(note, 'scrollHeight', 'get');
    vi.spyOn(note, 'clientHeight', 'get').mockReturnValue(40);
    heights.mockReturnValue(40);
    await act(async () => tell());
    expect(note.hasAttribute('tabindex')).toBe(false);
    heights.mockReturnValue(41);
    await act(async () => tell());
    expect(note.getAttribute('tabindex')).toBe('0');
    heights.mockReturnValue(40);
    await act(async () => tell());
    expect(note.hasAttribute('tabindex')).toBe(false);
  });

  test('what arrives in the rail is measured with it, and watched', async () => {
    setup();
    await hud();
    await act(async () => tell());
    const late = document.createElement('div');
    late.className = 'kb-hud-late';
    const seen = vi.spyOn(ResizeObserver.prototype, 'observe');
    await act(async () => { document.querySelector('.kb-hud-glass')!.append(late); await Promise.resolve(); });
    expect(style('--kb-hud-measured')).toBe('42px');
    expect(seen).toHaveBeenCalledWith(late);
    late.remove();
  });

  test('a HUD that does not stand at the window\'s top measures its tab from its own', async () => {
    setup();
    await hud();
    at.railTop = 10;
    await act(async () => tell());
    expect(tab()).toEqual(['76px', '88px', '184px', '196px']);
    at.auraTop = 240;
    await act(async () => tell());
    expect(tab()[3]).toBe('260px');
  });

  test('the tab follows the rail\'s own scroll', async () => {
    setup();
    await hud();
    await act(async () => tell());
    at.auraTop = 60;
    await act(async () => { document.querySelector('.kb-hud-bar')!.dispatchEvent(new Event('scroll')); });
    expect(tab()[0]).toBe('46px');
  });

  test('the width as the layout arrives, before anything says it changed', async () => {
    win(390, 844);
    setup();
    await hud();
    vi.stubGlobal('MutationObserver', class { observe() {} disconnect() {} takeRecords() { return []; } });
    await resize(844, 390);
    expect(style('--kb-hud-side')).toBe('120px');
  });

  test('signed out, the door\'s buttons are the pinned part', async () => {
    setup(false);
    await within(await region()).findByRole('link', { name: 'Sign in' });
    at.pinnedHeight = 104;
    await act(async () => tell());
    expect(section().style.getPropertyValue('--kb-hud-pinned')).toBe('104px');
    expect(style('--kb-hud-side')).toBe('120px');
  });

  test('upright again, the width is gone and the HUD\'s own height is back; unmounted, nothing is left', async () => {
    const view = setup();
    await hud();
    await act(async () => tell());
    await resize(390, 844);
    await act(async () => tell());
    expect(style('--kb-hud-side')).toBe('');
    expect(style('--kb-hud-measured')).toBe('190px');
    expect(section().style.getPropertyValue('--kb-hud-pinned')).toBe('');
    await act(async () => { document.querySelector('.kb-hud-bar')!.dispatchEvent(new Event('scroll')); });
    expect(style('--kb-hud-side'), 'a scroll upright measures no rail').toBe('');
    await resize(844, 390);
    /* Already, before any box says it changed: what the upright HUD puts away on leaving must not be the rail's. */
    expect(style('--kb-hud-measured')).toBe('0px');
    expect(style('--kb-hud-bar-measured')).toBe('0px');
    expect(style('--kb-hud-band')).toBe('0px');
    await act(async () => tell());
    expect(style('--kb-hud-side')).toBe('120px');
    view.unmount();
    expect(style('--kb-hud-side')).toBe('');
    expect(style('--kb-room-foot')).toBe('');
  });
});

describe('the seam on the rail', () => {
  test('runs down the right edge, out along the tab', () => {
    expect(seamPoints([86, 98, 194, 206], false, 120)).toBe('119,0 119,86 131,98 131,194 119,206 119,10000');
  });
  test('is straight where there is no tab', () => {
    expect(seamPoints(null, false, 168)).toBe('167,0 167,10000');
  });
});

describe('the hand\'s sheet', () => {
  const sheet = () => document.querySelector<HTMLElement>('.kb-hand-drawer')!;

  test('takes no tab points beside the rail, and takes them again upright', async () => {
    setup();
    await hud();
    await act(async () => tell());
    expect(tab()).toEqual(['86px', '98px', '194px', '206px']);
    for (const name of ['--tab-h', '--tab-a', '--tab-b', '--tab-c', '--tab-d']) expect(sheet().style.getPropertyValue(name), name).toBe('');
    await resize(390, 844);
    expect(sheet().style.getPropertyValue('--tab-h')).toBe('24px');
  });

  test.each([[844, 390, 'left of', /^translateX\(-\d/u], [390, 844, 'below', /^translateY\(\d/u]])('at %i by %i starts its opening %s its place, and lifts its cards in the feel\'s own ease', async (width, height, _side, from) => {
    root.setAttribute('data-kb-motion', 'full');
    root.setAttribute('data-kb-motion-feel', 'snappy');
    win(width, height);
    /* Under the Main board's least width, as a phone is; jsdom has no matchMedia, which reads as a desktop. */
    vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
    setup();
    await hud();
    await act(async () => section().querySelector<HTMLElement>('.kb-hud-hand')!.click());
    expect(sheet().style.getPropertyValue('--kb-hand-lift-ease')).toContain('cubic-bezier');
    await vi.waitFor(() => expect(sheet().style.transform).toMatch(from), { interval: 5 });
  });
});
