/**
 * The title bar as a deployed build draws it, now that the window toy's last PR has lifted its flag
 * (docs/plans/2026-12-19-window-toy-plan.md, Task 4): Minimize and Close are the window's own there too. `WHERE` is mocked to
 * 'deployed', so a flag left behind around the toy would make these red; Frame.test.tsx holds the rest of the bar.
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
    session: async () => ({ signedIn, account: signedIn ? 'acc' : null, bar: null, conductAccepted: true }),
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

describe('the title bar as deployed', () => {
  test('Minimize takes the page to the taskbar item', async () => {
    setup(true);
    const min = within(group()).getByRole('button', { name: 'Minimize' });
    expect(min).not.toHaveAttribute('aria-disabled', 'true');
    await userEvent.click(min);
    expect(document.documentElement.getAttribute('data-kb-window')).toBe('minimized');
    expect(document.querySelector('.kb-taskbar-item')).not.toBeNull();
  });

  test('signed in, Close takes the page to the desktop at the Index, not to My characters', async () => {
    setup(true);
    await screen.findByRole('region', { name: 'Game HUD' });
    await userEvent.click(await within(group()).findByRole('button', { name: 'Close' }));
    expect(here()).toBe('/');
    expect(document.documentElement.getAttribute('data-kb-window')).toBe('closed');
  });

  test('signed out, Close is drawn and closes the window', async () => {
    setup(false);
    await screen.findByRole('region', { name: 'Game HUD' });
    await userEvent.click(within(group()).getByRole('button', { name: 'Close' }));
    expect(document.documentElement.getAttribute('data-kb-window')).toBe('closed');
  });
});
