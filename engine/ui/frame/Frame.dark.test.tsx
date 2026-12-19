/**
 * The title bar as a deployed build draws it, while the window-toy flag is dark (docs/plans/2026-12-19-window-toy-plan.md):
 * Minimize is disabled and Close is the pause menu's, signed in only. `WHERE` is mocked to 'deployed' so the frame reads the
 * flag as a deployed build does; Frame.test.tsx holds the lit title bar.
 */
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { KayfaApi, MyCharacter } from '../data/api.ts';
import { KayfaProvider, type Kayfa } from '../context.tsx';
import { BootProvider } from '../boot.tsx';
import { PlayerProvider } from '../player.tsx';
import { RouterProvider } from '../router.tsx';
import { testGlass } from '../test-world.tsx';
import { forgetBoard } from '../glass/back.ts';
import { Frame } from './Frame.tsx';
import { ENGINE_DEFAULT_PRONOUNS } from '../../rules/pronouns.ts';

vi.mock('../where.ts', () => ({ WHERE: 'deployed' }));

const mine = (id: string, name: string): MyCharacter => ({
  id, name, pronouns: ENGINE_DEFAULT_PRONOUNS, class: 'heel', classSince: '2026-10-01T00:00:00Z', classShownAt: null, classDueAt: null, turnOpensAt: null, debutedAt: '2026-10-01T00:00:00Z',
  retiredAt: null, pendingTurn: null, presenceHidden: false,
});

function setup(signedIn: boolean) {
  const api = {
    now: () => Date.now(),
    session: async () => ({ signedIn, account: signedIn ? 'acc' : null }),
    onSession: () => () => {},
    myCharacters: async () => [mine('a', 'Pipewrench')],
    wallet: async () => ({ balance: 240, cap: 600 }),
    myCards: async () => [],
    estimate: async () => ({ entries: [], lines: [], asOf: null, freshAfter: null }),
    characters: async () => [],
    boards: async () => {
      if (!signedIn) throw new Error('reads answer only for a session');
      return [{ id: 'g', slug: 'general', name: 'General' }];
    },
    nextSettlementAt: async () => '2026-10-31T08:17:00Z',
    jobStatus: async () => [],
    preferences: async () => ({ tips: 'off', tipsSeen: [] }),
    alertsUnread: async () => 0,
    subscribeAccount: () => () => {},
    subscribeReach: () => () => {},
    actsById: async () => [],
    thread: async () => null,
    suggest: async () => ({ threads: [], characters: [], boards: [] }),
  } as unknown as KayfaApi;
  const kayfa = {
    api,
    instance: { cards: [], settings: { economy: {} }, classes: [{ key: 'heel', name: 'Heel' }] },
    ui: { glass: testGlass, licensing: { source: 'https://example.com/source', terms: 'T', credits: [] }, copy: { siteName: 'Divided World', siteTagline: 'dw.gripe', shopName: 'The Vending Machine', badges: [] }, cards: [], frontDoor: { prompt: { title: 'Who will you play as?', line: 'A test game.' } } },
    settings: { walletCap: 600, registrationMode: 'invite' },
  } as unknown as Kayfa;
  render(
    <RouterProvider>
      <KayfaProvider value={kayfa}>
        <PlayerProvider api={api}>
          <BootProvider boot={null}><Frame><p>page</p></Frame></BootProvider>
        </PlayerProvider>
      </KayfaProvider>
    </RouterProvider>,
  );
}

const here = () => window.location.pathname + window.location.search + window.location.hash;
const group = () => screen.getByRole('group', { name: 'Window' });

beforeEach(() => { document.documentElement.setAttribute('data-kb-motion', 'reduce'); localStorage.clear(); sessionStorage.clear(); forgetBoard(); window.history.replaceState(null, '', '/b/general?page=2'); });
afterEach(() => { cleanup(); document.documentElement.removeAttribute('data-kb-motion'); vi.unstubAllGlobals(); });

describe('the title bar while the window-toy flag is dark', () => {
  test('Minimize is disabled, and pressing it leaves the window open with no taskbar item', async () => {
    setup(true);
    const min = within(group()).getByRole('button', { name: 'Minimize' });
    expect(min).toHaveAttribute('aria-disabled', 'true');
    await userEvent.click(min);
    expect(document.documentElement.hasAttribute('data-kb-window')).toBe(false);
    expect(document.querySelector('.kb-taskbar-item')).toBeNull();
  });

  test('signed in, Close is the pause menu\'s: it goes to My characters and closes nothing', async () => {
    setup(true);
    await screen.findByRole('region', { name: 'Game HUD' });
    await userEvent.click(await within(group()).findByRole('button', { name: 'Close' }));
    expect(here()).toBe('/characters');
    expect(document.documentElement.hasAttribute('data-kb-window')).toBe(false);
  });

  test('signed out, there is no Close', async () => {
    setup(false);
    await screen.findByRole('region', { name: 'Game HUD' });
    expect(within(group()).queryByRole('button', { name: 'Close' })).toBeNull();
  });
});
