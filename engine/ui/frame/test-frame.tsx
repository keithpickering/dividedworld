/**
 * The frame's test harness, shared by Frame.test.tsx and Frame.window.test.tsx (the window toy's tests run in their own
 * file, #2055): a backend that answers what the frame reads, the app's providers around a Frame, and the hooks that
 * reset what a test leaves behind. A test file calls `resetFrame` and `restoreFrame` in its own beforeEach and afterEach.
 */
import { render, screen } from '@testing-library/react';
import { vi } from 'vitest';
import type { ReactNode } from 'react';
import type { JobRow } from '../../rules/jobs.ts';
import type { AccountListener, Boot, Character, KayfaApi, MyCharacter } from '../data/api.ts';
import { KayfaProvider, type Kayfa } from '../context.tsx';
import { BootProvider } from '../boot.tsx';
import { PlayerProvider } from '../player.tsx';
import { RouterProvider } from '../router.tsx';
import { testGlass } from '../test-world.tsx';
import { forgetBoard, keepBoardPlace } from '../glass/back.ts';
import { Frame } from './Frame.tsx';
import { ENGINE_DEFAULT_PRONOUNS } from '../../rules/pronouns.ts';
export const mine = (id: string, name: string, cls = 'heel'): MyCharacter => ({
  id, name, pronouns: ENGINE_DEFAULT_PRONOUNS, class: cls, classSince: '2026-10-01T00:00:00Z', classShownAt: null, classDueAt: null, turnOpensAt: null, debutedAt: '2026-10-01T00:00:00Z',
  retiredAt: null, pendingTurn: null, presenceHidden: false,
});
export const pub = (id: string, name: string): Character => ({
  id, name, title: '', signature: '', avatarSquare: `data:image/webp;base64,${id}`, avatarPortrait: null, squareFrame: null, portraitFrame: null, portraitTallness: null, outfit: [], trophies: [], pipStyle: 'default', pronouns: ENGINE_DEFAULT_PRONOUNS, joined: '2026-10-01', group: 'members',
});

/* The glass routes as the app names them (web/src/App.tsx): the router's moves into them keep the board's place. */
const GLASS = new Set(['/alerts', '/characters', '/characters/new', '/characters/edit', '/invites', '/settings', '/sign-in', '/register', '/log', '/log/settlement']);
const isGlass = (path: string) => GLASS.has(path);

/* What the backend says of the player's alerts: the count, and the channel the player's account hears (the test sends on it). */
export const alerts: { unread: number; account: AccountListener | null; subscribed: number; reads: number } = { unread: 0, account: null, subscribed: 0, reads: 0 };

/** What `job_status` reads in these tests: every job's run just now (running) unless a test sets `settleLastOk` to an old time (stopped). */
let settleLastOk: string | null = null;
/** Makes the settle job's last good run this old (stopped), until the next test. */
export function settledAt(iso: string) { settleLastOk = iso; }
const jobRows = (): JobRow[] => {
  const now = new Date().toISOString();
  return [{ job: 'kayfabb-settle', schedule: '* * * * *', active: true, firstSeen: now, lastOkAt: settleLastOk ?? now, grace: null }];
};

const accountListeners = new Set<AccountListener>();

export function setup(signedIn = true, characters: readonly MyCharacter[] | 'fails' = [mine('a', 'Pipewrench'), mine('b', 'Mrs. Hooligan', 'face')], page = <p>page</p>, registrationMode: 'invite' | 'open' | 'closed' = 'invite', balance = 240, face: (id: string) => Character = (id) => pub(id, id), settingsCap = 600, boot: Boot | null = null, wrap: (frame: ReactNode) => ReactNode = (frame) => frame) {
  const api = {
    now: () => Date.now(),
    session: async () => ({ signedIn, account: signedIn ? 'acc' : null, bar: null, conductAccepted: true }),
    onSession: () => () => {},
    myCharacters: async () => { if (characters === 'fails') throw new Error('down'); return characters; },
    wallet: async () => ({ balance, cap: 600 }),
    myCards: async () => [{ card: 'whoops', held: 2 }, { card: 'stick-around', held: 1 }],
    estimate: async () => ({ entries: [{ character: 'a', reason: 'face.cheered', amount: 85 }], lines: [], asOf: null, freshAfter: null }),
    characters: vi.fn(async (ids: readonly string[]) => ids.map((id) => face(id))),
    boards: async () => {
      if (!signedIn) throw new Error('reads answer only for a session');
      return [{ id: 'g', slug: 'general', name: 'General' }, { id: 's', slug: 'announcements', name: 'The System' }];
    },
    nextSettlementAt: async () => '2026-10-31T08:17:00Z',
    jobStatus: async () => jobRows(),
    /* The frame holds the page's tips (engine/ui/tips/Tips.tsx), which read the account's state; these have them off. */
    preferences: async () => ({ tips: 'off', tipsSeen: [] }),
    alertsUnread: async () => { alerts.reads += 1; return alerts.unread; },
    /* The real client shares one channel per topic (web/src/data/supabase.ts's join), so the HUD's alerts and the player's own `self` listener hear
       one `account:<id>` channel: a channel is counted when its first listener joins, and `alerts.account` calls every listener. */
    subscribeAccount: (l: AccountListener) => {
      accountListeners.add(l);
      if (accountListeners.size === 1) alerts.subscribed += 1;
      alerts.account = { onAlert: (a) => accountListeners.forEach((x) => x.onAlert?.(a)), onSelf: () => accountListeners.forEach((x) => x.onSelf?.()) };
      return () => { accountListeners.delete(l); if (accountListeners.size === 0) alerts.account = null; };
    },
    subscribeReach: () => () => {},
    actsById: async () => [],
    thread: async () => null,
    suggest: vi.fn(async () => ({
      threads: [{ id: 't-1', title: 'Wario Ware tier list', board: 'g', boardName: 'General' }],
      characters: [{ id: 'c-9', name: 'Waribob' }],
      boards: [{ id: 'g', slug: 'general', name: 'General' }],
    })),
  } as unknown as KayfaApi;
  const kayfa = {
    api,
    instance: {
      /* Rules enough for the hand to price and draw each card (engine/ui/cards/faces.ts). */
      cards: [
        { key: 'whoops', name: 'Whoops!', alignment: 'salty', rarity: 'common', playPrice: () => 0 },
        { key: 'stick-around', name: 'Stick Around', alignment: 'sweet', rarity: 'common', playPrice: () => 0 },
      ],
      settings: { economy: { 'whoops.price': 100, 'stick.price': 100 } },
      classes: [{ key: 'face', name: 'Face' }, { key: 'heel', name: 'Heel' }],
    },
    ui: { glass: testGlass, licensing: { source: 'https://example.com/source', terms: 'T', credits: [] }, copy: { siteName: 'Divided World', siteTagline: 'dw.gripe', shopName: 'The Vending Machine', badges: [['Game', 'On'], ['Masks', 'On'], ['Kilter', 'Off']] }, cards: [], frontDoor: { prompt: { title: 'Who will you play as?', line: 'A test game, played in masks.' } } },
    settings: { walletCap: settingsCap, registrationMode },
  } as unknown as Kayfa;
  const view = render(
    <RouterProvider onMove={keepBoardPlace(isGlass)}>
      <KayfaProvider value={kayfa}>
        <PlayerProvider api={api}>
          <BootProvider boot={boot}>{wrap(<Frame>{page}</Frame>)}</BootProvider>
        </PlayerProvider>
      </KayfaProvider>
    </RouterProvider>,
  );
  return { api, unmount: view.unmount };
}

export const here = () => window.location.pathname + window.location.search + window.location.hash;
export const hud = () => screen.findByRole('region', { name: 'Game HUD' });

/** A window this wide, as matchMedia answers it (jsdom has none). */
export function width(px: number) {
  vi.stubGlobal('matchMedia', (q: string) => {
    const m = /\((min|max)-width:\s*([\d.]+)px\)/.exec(q);
    const matches = m ? (m[1] === 'min' ? px >= Number(m[2]) : px <= Number(m[2])) : false;
    return { matches, media: q, addEventListener: () => {}, removeEventListener: () => {} } as unknown as MediaQueryList;
  });
  vi.stubGlobal('innerWidth', px);
  Object.defineProperty(document.documentElement, 'clientWidth', { configurable: true, get: () => px });
}

/* These tests look at the page the moment the hand drawer closes (it stays mounted and plays its exit imperatively, glass/play.ts), as under Off; its exit at full motion is the one test that sets it. */
/** Each test's start and end for the frame's harness: each file that uses it calls these in its own hooks. */
export function resetFrame() { accountListeners.clear(); settleLastOk = null; document.documentElement.setAttribute('data-kb-motion', 'reduce'); alerts.unread = 0; alerts.account = null; alerts.subscribed = 0; alerts.reads = 0; localStorage.clear(); sessionStorage.clear(); forgetBoard(); window.history.replaceState(null, '', '/'); }
export function restoreFrame() { document.documentElement.removeAttribute('data-kb-motion'); vi.unstubAllGlobals(); vi.restoreAllMocks(); delete (document.documentElement as { clientWidth?: number }).clientWidth; }

/** The frame's children a reader meets, in order: the window's ground (aria-hidden, drawn under them all) is none of them. */
export const drawn = (): Element[] => [...document.querySelector('.kb-frame')!.children].filter((c) => !c.classList.contains('kb-frame-ground'));
