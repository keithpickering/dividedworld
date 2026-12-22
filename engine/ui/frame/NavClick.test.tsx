/**
 * The board's click (the board-click design, sections 2 to 4): a move the rule passes plays the instance's `boardSounds.navigate` once in the
 * group `board.navigate` with no caption; a move it refuses, an instance that names no key, and a bare page with no provider say nothing;
 * a key with no slot throws; the key is warmed only while the interface bus is on; a second move while the first sounds leaves one voice.
 * The toolbar's Back, Forward and Refresh are told through the real router, each with its own `by`, and Refresh still reads the page again.
 */
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useEffect } from 'react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { KayfaProvider, type Kayfa } from '../context.tsx';
import { fakeSound } from '../audio/test-sound.ts';
import { resetSound, setSoundPreference } from '../audio/sound.ts';
import { RouterProvider, useMoveStart, useNavigate, useRouterInternals, type MoveStart, type RouteLike } from '../router.tsx';
import { NavClick } from './NavClick.tsx';
import { markPress } from './nav-click.ts';
import { Toolbar } from './Toolbar.tsx';

/* Every play the page's mixer is asked for, with the options it was asked with. */
const seen = vi.hoisted(() => ({ plays: [] as { key: string; opts: Record<string, unknown> | undefined }[] }));
vi.mock('../audio/mixer.ts', async (importOriginal) => {
  const real = await importOriginal<typeof import('../audio/mixer.ts')>();
  return {
    ...real,
    createMixer: (deps: Parameters<typeof real.createMixer>[0]) => {
      const mixer = real.createMixer(deps);
      const play = mixer.play.bind(mixer);
      return { ...mixer, play: (slot: Parameters<typeof play>[0], opts: Parameters<typeof play>[1]) => { seen.plays.push({ key: slot.key, opts }); return play(slot, opts); } };
    },
  };
});

const slot = { key: 'board.navigate', src: '/click.mp3', bus: 'interface' as const, caption: 'A click', captionKind: 'incidental' as const };
const kayfa = (boardSounds?: { navigate?: string }, slots = [slot]) => ({ ui: { sounds: { slots }, ...(boardSounds ? { boardSounds } : {}) } }) as unknown as Kayfa;
const isGlass = (p: string) => p === '/glass' || p.startsWith('/glass/');

/* The real router, with a handle on its `navigate`, so a move is a move the board starts. */
const handle: { navigate: ReturnType<typeof useNavigate> | null } = { navigate: null };
const Grab = () => { handle.navigate = useNavigate(); return null; };
const go = (to: string, options?: { replace?: boolean }) => act(async () => { handle.navigate!(to, options); await Promise.resolve(); await Promise.resolve(); });

const interfaceOn = (on = true) => setSoundPreference({ gameSound: 'off', gameVolume: 100, interfaceSound: on ? 'on' : 'off', interfaceVolume: 100, captions: 'important' });
const gesture = () => act(async () => { document.dispatchEvent(new Event('pointerdown', { bubbles: true })); await Promise.resolve(); await Promise.resolve(); });
const mount = (k: Kayfa) => render(<RouterProvider><Grab /><KayfaProvider value={k}><NavClick isGlass={isGlass} /></KayfaProvider></RouterProvider>);

let sound: ReturnType<typeof fakeSound>;
beforeEach(() => { window.history.replaceState(null, '', '/'); seen.plays.length = 0; sound = fakeSound(); interfaceOn(); });
afterEach(() => { cleanup(); resetSound(); });

describe('NavClick', () => {
  test('draws nothing', () => {
    const { container } = mount(kayfa({ navigate: 'board.navigate' }));
    expect(container.innerHTML).toBe('');
  });

  test('a move the rule passes plays the key once, in group board.navigate, with one voice, a 5 ms fade and no caption', async () => {
    mount(kayfa({ navigate: 'board.navigate' }));
    await gesture();
    await go('/b/general');
    expect(seen.plays).toHaveLength(1);
    expect(seen.plays[0]!.key).toBe('board.navigate');
    expect(seen.plays[0]!.opts).toMatchObject({ group: 'board.navigate', voices: 1, fadeMs: 5, caption: null });
    expect(sound.sources).toHaveLength(1);
  });

  test('a move into the glass, and a replace, play nothing', async () => {
    mount(kayfa({ navigate: 'board.navigate' }));
    await gesture();
    await go('/b/general', { replace: true });
    await go('/glass/settings');
    expect(seen.plays).toHaveLength(0);
  });

  test('an instance with no boardSounds, or none for navigate, plays nothing', async () => {
    const r = mount(kayfa());
    await gesture();
    await go('/b/general');
    r.unmount();
    mount(kayfa({}));
    await go('/b/general');
    expect(seen.plays).toHaveLength(0);
  });

  test('a key with no slot throws, as useSound does', async () => {
    mount(kayfa({ navigate: 'board.navigate' }, []));
    await expect(go('/b/general')).rejects.toThrow();
  });

  test('a move made while a press is marked plays nothing, and the next one after its task ends plays', async () => {
    mount(kayfa({ navigate: 'board.navigate' }));
    await gesture();
    markPress();
    await go('/b/general');
    expect(seen.plays).toHaveLength(0);
    await act(async () => { await new Promise((res) => setTimeout(res, 0)); });
    await go('/b/other');
    expect(seen.plays).toHaveLength(1);
  });

  test('outside a KayfaProvider it is silent', async () => {
    render(<RouterProvider><Grab /><NavClick isGlass={isGlass} /></RouterProvider>);
    await go('/b/general');
    expect(seen.plays).toHaveLength(0);
  });

  test('the key is fetched while the interface bus is on, and not while it is off', async () => {
    interfaceOn(false);
    const r = mount(kayfa({ navigate: 'board.navigate' }));
    await act(async () => { await Promise.resolve(); });
    expect(sound.fetched).not.toHaveBeenCalled();
    r.unmount();
    interfaceOn(true);
    mount(kayfa({ navigate: 'board.navigate' }));
    await act(async () => { await new Promise((res) => setTimeout(res, 0)); });
    expect(sound.fetched).toHaveBeenCalledWith('/click.mp3');
  });

  test('a second move while the first still sounds leaves one voice: the first is stopped, the second is not', async () => {
    mount(kayfa({ navigate: 'board.navigate' }));
    await gesture();
    await go('/b/general');
    await go('/b/other');
    expect(sound.sources).toHaveLength(2);
    expect(sound.sources[0]!.stop).toHaveBeenCalled();
    expect(sound.sources[1]!.stop).not.toHaveBeenCalled();
  });
});

describe('the toolbar tells the router, which tells the listeners', () => {
  test('Back, Forward and Refresh each tell a start with their own by', () => {
    const starts: MoveStart[] = [];
    vi.stubGlobal('navigation', undefined);
    const back = vi.spyOn(history, 'back').mockImplementation(() => undefined);
    const forward = vi.spyOn(history, 'forward').mockImplementation(() => undefined);
    const Spy = () => { useMoveStart((s) => starts.push(s)); return null; };
    render(<KayfaProvider value={kayfa()}><RouterProvider><Spy /><Toolbar /></RouterProvider></KayfaProvider>);
    /* The history answers a Back or a Forward with a popstate, which the router marks as the board's own. */
    const answer = (to: string) => act(() => { window.history.replaceState(null, '', to); window.dispatchEvent(new PopStateEvent('popstate')); });
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    answer('/b/one');
    fireEvent.click(screen.getByRole('button', { name: 'Forward' }));
    answer('/b/two');
    fireEvent.click(screen.getByRole('button', { name: 'Refresh' }));
    expect(starts.map((s) => [s.by, s.replace])).toEqual([['back', false], ['forward', false], ['reload', true]]);
    expect(back).toHaveBeenCalledTimes(1);
    expect(forward).toHaveBeenCalledTimes(1);
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  test('Refresh is told once and still reads the page again', async () => {
    let loads = 0;
    const routes: readonly RouteLike[] = [{ path: '/t/:id', load: () => { loads++; return Promise.resolve({}); } }];
    const starts: MoveStart[] = [];
    const Shell = () => { const { attach } = useRouterInternals(); useEffect(() => { attach(routes); }, [attach]); useMoveStart((s) => starts.push(s)); return null; };
    window.history.replaceState(null, '', '/t/9');
    render(<KayfaProvider value={kayfa()}><RouterProvider><Shell /><Toolbar /></RouterProvider></KayfaProvider>);
    await waitFor(() => expect(loads).toBe(1));
    fireEvent.click(screen.getByRole('button', { name: 'Refresh' }));
    await waitFor(() => expect(loads).toBe(2));
    expect(starts.map((s) => [s.by, s.to])).toEqual([['reload', '/t/9']]);
  });
});
