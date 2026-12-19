import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { WAY_OUT } from '../orbs/fill.ts';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { AnimatePresence } from 'motion/react';
import { useTipsStore } from '../tips/Tips.tsx';
import type { TipsStore } from '../tips/store.ts';
import { Leaving } from '../glass/Held.tsx';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { AccountListener, Boot, Character, KayfaApi, MyCharacter } from '../data/api.ts';
import { ALERTS_UNREAD_BOUND } from '../data/api.ts';
import { KayfaProvider, type Kayfa } from '../context.tsx';
import { BootProvider } from '../boot.tsx';
import { seededChance } from '../chance.ts';
import { PlayerProvider, hudKey, usePlayer } from '../player.tsx';
import { RouterProvider, useRouterInternals } from '../router.tsx';
import { Routes } from '../routes.tsx';
import { buildWorld, renderIn, testGlass } from '../test-world.tsx';
import { boardPlace, forgetBoard, keepBoardPlace } from '../glass/back.ts';
import { boardSwitch } from '../glass/board.ts';
import { Link, useLocation, useNavigationGuard } from '../router.tsx';
import { axeViolations, describeViolations } from '../a11y.ts';
import { tokensOf } from '../contrast.ts';
import { Frame } from './Frame.tsx';
import { PageTitle } from '../title.ts';
import { LoadedThread } from '../loaded.tsx';
import { ENGINE_DEFAULT_PRONOUNS } from '../../rules/pronouns.ts';
import type { JobRow } from '../../rules/jobs.ts';

const mine = (id: string, name: string, cls = 'heel'): MyCharacter => ({
  id, name, pronouns: ENGINE_DEFAULT_PRONOUNS, class: cls, classSince: '2026-10-01T00:00:00Z', classShownAt: null, classDueAt: null, turnOpensAt: null, debutedAt: '2026-10-01T00:00:00Z',
  retiredAt: null, pendingTurn: null, presenceHidden: false,
});
const pub = (id: string, name: string): Character => ({
  id, name, title: '', signature: '', avatarSquare: `data:image/webp;base64,${id}`, avatarPortrait: null, squareFrame: null, portraitFrame: null, portraitTallness: null, outfit: [], trophies: [], pipStyle: 'default', pronouns: ENGINE_DEFAULT_PRONOUNS, joined: '2026-10-01', group: 'members',
});

/* The glass routes as the app names them (web/src/App.tsx): the router's moves into them keep the board's place. */
const GLASS = new Set(['/alerts', '/characters', '/characters/new', '/characters/edit', '/invites', '/settings', '/sign-in', '/register', '/log', '/log/settlement']);
const isGlass = (path: string) => GLASS.has(path);

/* What the backend says of the player's alerts: the count, and the channel the player's account hears (the test sends on it). */
const alerts: { unread: number; account: AccountListener | null; subscribed: number; reads: number } = { unread: 0, account: null, subscribed: 0, reads: 0 };

/** What `job_status` reads in these tests: every job's run just now (running) unless a test sets `settleLastOk` to an old time (stopped). */
let settleLastOk: string | null = null;
const jobRows = (): JobRow[] => {
  const now = new Date().toISOString();
  return [{ job: 'kayfabb-settle', schedule: '* * * * *', active: true, firstSeen: now, lastOkAt: settleLastOk ?? now, grace: null }];
};

const accountListeners = new Set<AccountListener>();

function setup(signedIn = true, characters: readonly MyCharacter[] | 'fails' = [mine('a', 'Pipewrench'), mine('b', 'Mrs. Hooligan', 'face')], page = <p>page</p>, registrationMode: 'invite' | 'open' | 'closed' = 'invite', balance = 240, face: (id: string) => Character = (id) => pub(id, id), settingsCap = 600, boot: Boot | null = null, wrap: (frame: ReactNode) => ReactNode = (frame) => frame) {
  const api = {
    now: () => Date.now(),
    session: async () => ({ signedIn, account: signedIn ? 'acc' : null }),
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

const here = () => window.location.pathname + window.location.search + window.location.hash;
const hud = () => screen.findByRole('region', { name: 'Game HUD' });

/** A window this wide, as matchMedia answers it (jsdom has none). */
function width(px: number) {
  vi.stubGlobal('matchMedia', (q: string) => {
    const m = /\((min|max)-width:\s*([\d.]+)px\)/.exec(q);
    const matches = m ? (m[1] === 'min' ? px >= Number(m[2]) : px <= Number(m[2])) : false;
    return { matches, media: q, addEventListener: () => {}, removeEventListener: () => {} } as unknown as MediaQueryList;
  });
  vi.stubGlobal('innerWidth', px);
  Object.defineProperty(document.documentElement, 'clientWidth', { configurable: true, get: () => px });
}

/* These tests look at the page the moment the hand drawer closes (it stays mounted and plays its exit imperatively, glass/play.ts), as under Off; its exit at full motion is the one test that sets it. */
beforeEach(() => { accountListeners.clear(); settleLastOk = null; document.documentElement.setAttribute('data-kb-motion', 'reduce'); alerts.unread = 0; alerts.account = null; alerts.subscribed = 0; alerts.reads = 0; localStorage.clear(); sessionStorage.clear(); forgetBoard(); window.history.replaceState(null, '', '/'); });
afterEach(() => { document.documentElement.removeAttribute('data-kb-motion'); vi.unstubAllGlobals(); vi.restoreAllMocks(); delete (document.documentElement as { clientWidth?: number }).clientWidth; });

/** The frame's children a reader meets, in order: the window's ground (aria-hidden, drawn under them all) is none of them. */
const drawn = (): Element[] => [...document.querySelector('.kb-frame')!.children].filter((c) => !c.classList.contains('kb-frame-ground'));

describe('the counterfeit quote\'s filter', () => {
  test('is drawn once by the frame, hidden from the reading order, for every post on the page to use', () => {
    setup(true, undefined, <><p>post one</p><p>post two</p></>);
    const filters = document.querySelectorAll('filter#kb-wobble');
    expect(filters).toHaveLength(1);
    expect(filters[0]!.closest('svg')).toHaveAttribute('aria-hidden', 'true');
    expect(filters[0]!.querySelector('feTurbulence')).not.toBeNull();
    expect(filters[0]!.querySelector('feDisplacementMap')).not.toBeNull();
  });
});

describe('the toolbar: the frame wears it', () => {
  test('is drawn once, as the Browser toolbar, and the banner holds no meter', () => {
    setup();
    expect(screen.getByRole('toolbar', { name: 'Browser' })).toBeInTheDocument();
    /* The title bar is drawn first, and the toolbar right under it. */
    expect(screen.getByRole('toolbar', { name: 'Browser' }).closest('.kb-tb')).toBe(drawn()[1]);
    expect(within(screen.getByRole('banner')).queryByRole('progressbar')).toBeNull();
    expect(screen.getAllByRole('progressbar')).toHaveLength(1);
    expect(document.querySelector('.kb-banner .kb-address')).toBeNull();
  });

  test('its progressbar runs while a click\'s load is out', async () => {
    window.history.replaceState(null, '', '/b/general');
    const routes = [
      { path: '/b/general', render: () => <p>the board</p> },
      { path: '/alerts', load: () => new Promise<unknown>(() => undefined), render: () => <p>the alerts</p> },
    ];
    setup(true, undefined, <Routes routes={routes} />);
    const bar = screen.getByRole('progressbar', { name: 'Loading the page' });
    expect(bar).toHaveAttribute('aria-valuenow', '0');
    await userEvent.click(await within(await hud()).findByRole('link', { name: /Alerts/u }));
    await waitFor(() => expect(Number(bar.getAttribute('aria-valuenow'))).toBeGreaterThan(0));
    expect(within(screen.getByRole('banner')).queryByRole('progressbar')).toBeNull();
  });
});

describe('the toolbar\'s stacking, read from the stylesheets', () => {
  const css = (f: string) => readFileSync(join(process.cwd(), f), 'utf8');
  /**
   * The z-index of the BASE rule for a selector: the first top-level rule whose selector list has exactly this selector. Comments are
   * dropped first, and every at-rule block (`@media`, `@supports`, `@keyframes`) is skipped whole, so a z-index a media query sets for one
   * width is never mistaken for the one the rule has everywhere. It fails the test naming the selector when there is none.
   */
  const zOf = (sheet: string, selector: string): number => {
    const text = sheet.replace(/\/\*[\s\S]*?\*\//gu, '');
    let depth = 0;
    let start = 0;
    let open = 0;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (c === '{') { if (depth === 0) open = i; depth++; }
      else if (c === '}') {
        depth--;
        if (depth === 0) {
          const prelude = text.slice(start, open).trim();
          start = i + 1;
          if (prelude.startsWith('@')) continue;
          const list = prelude.split(/,(?![^(]*\))/u).map((x) => x.trim());
          if (!list.includes(selector)) continue;
          const z = /(?:^|[;{\s])z-index:\s*(-?\d+)/u.exec(text.slice(open, i));
          if (z) return Number(z[1]);
        }
      } else if (c === ';' && depth === 0) start = i + 1;
    }
    throw new Error(`no base rule with a z-index on ${selector}`);
  };
  const toolbar = css('engine/ui/frame/toolbar.css');
  const frame = css('engine/ui/frame/frame.css');
  const tb = () => zOf(toolbar, '.kb-tb');

  test('the toolbar (.kb-tb) is over the vignette (.kb-vignette) and under the HUD (.kb-hud) and the toasts (.kb-toasts)', () => {
    expect(tb()).toBeGreaterThan(zOf(frame, '.kb-vignette'));
    expect(tb()).toBeLessThan(zOf(frame, '.kb-hud'));
    expect(tb()).toBeLessThan(zOf(css('engine/ui/alerts/toasts.css'), '.kb-toasts'));
  });

  /* The phone's HUD takes the desk's tab (the phone HUD tab plan, Task 1): the glass is cut to the tab, the seam is drawn, and nothing clips the bar to a band. */
  test('the phone\'s HUD is cut to the tab: no ruled edge, no hidden seam, no uncut ground, no clipped glass, and the bar takes the tab\'s cut at every width', () => {
    const bare = frame.replace(/\/\*[\s\S]*?\*\//gu, '');
    const phone = (selector: string) => [...bare.matchAll(/(:where\(:root\[data-kb-layout='phone'\][^)]*\)[^{]*)\{([^}]*)\}/gu)].filter((m) => m[1]!.includes(selector));
    expect(phone('.kb-hud-glass').map((m) => m[2]).join(';')).not.toMatch(/border-top|overflow/u);
    expect(phone('.kb-hud-ground').map((m) => m[2]).join(';')).not.toMatch(/clip-path/u);
    expect(phone('.kb-hud-seam').filter((m) => /display:\s*none/u.test(m[2]!))).toEqual([]);
    expect(bare).not.toMatch(/:not\(\[data-kb-layout='phone'\]\)\) \.kb-hud-bar \{[^}]*clip-path/u);
    expect(bare).toMatch(/\n\.kb-hud-bar \{[^}]*clip-path: polygon\(/u);
    expect(bare).toMatch(/\n\.kb-hud \{[^}]*pointer-events: none/u);
    expect(phone('.kb-hud-aura--empty').filter((m) => /display:\s*none/u.test(m[2]!))).toEqual([]);
  });

  /* The phone's rows (the phone HUD tab plan, Task 1): the tab's aura first, the controls second, the past-the-cap note third, and at larger text each control and the note one row lower. */
  test('the phone\'s bar rows: the aura in row 1 centered, the controls in row 2, the note in row 3, and each a row lower at larger text', () => {
    const bare = frame.replace(/\/\*[\s\S]*?\*\//gu, '');
    const rules = (head: RegExp, cls: string) => [...bare.matchAll(/\n(:where\([^{}]*\)\s*[^{}]*?)\{([^}]*)\}/gu)]
      .filter((m) => head.test(m[1]!) && m[1]!.split(',').some((sel) => sel.trim().endsWith(cls)));
    const decl = (ms: RegExpMatchArray[], prop: string) => ms.map((m) => new RegExp(`(?:^|[;\\s])${prop}:\\s*([^;]+)`, 'u').exec(m[2]!)?.[1]?.trim()).filter((v) => v !== undefined).at(-1);
    const plain = /^:where\(:root\[data-kb-layout='phone'\]\)/u;
    const larger = /data-kb-text-size\]:not\(\[data-kb-text-size='100'\]\)/u;
    const at = (cls: string) => rules(plain, cls).filter((m) => !larger.test(m[1]!));
    const big = (cls: string) => rules(larger, cls);
    expect(decl(at('.kb-hud-aura'), 'grid-row')).toBe('1');
    expect(decl(at('.kb-hud-aura'), 'grid-column')).toBe('1 / -1');
    expect(decl(at('.kb-hud-aura'), 'justify-self')).toBe('center');
    /* The bell, Menu and Hand are the buttons' cluster's (`.kb-hud-side`, issue #2018), in its one row; the cluster is in the bar's controls row. */
    for (const cls of ['.kb-hud-avatar', '.kb-hud-swap', '.kb-hud-side']) expect(decl(at(cls), 'grid-row'), `${cls} is in row 2`).toBe('var(--kb-hud-controls-row, 2)');
    for (const cls of ['.kb-hud-menu', '.kb-hud-hand', '.kb-hud-alerts']) expect(decl(at(cls), 'grid-row'), `${cls} is in the cluster's row`).toBe('1');
    expect(decl(at('.kb-hud-orbs-note'), 'grid-row')).toBe('calc(var(--kb-hud-controls-row, 2) + 1)');
    expect(decl(at('.kb-hud-orbs-note'), 'grid-column')).toBe('1 / -1');
    expect(decl(big('.kb-hud-side'), 'grid-row'), 'the buttons\' cluster one row lower at larger text').toBe('var(--kb-hud-buttons-row, 3)');
    for (const cls of ['.kb-hud-menu', '.kb-hud-hand', '.kb-hud-alerts']) expect(decl(big(cls), 'grid-row'), `${cls} keeps the cluster's row at larger text`).toBeUndefined();
    expect(decl(big('.kb-hud-swap'), 'grid-row')).toBeUndefined();
    expect(decl(big('.kb-hud-orbs-note'), 'grid-row')).toBe('calc(var(--kb-hud-controls-row, 2) + 2)');
    expect(big('.kb-hud-aura')).toEqual([]);
    /* With no aura (the HUD's `data-kb-aura='none'`, #1669) the controls take the first row, and past 100% text the bell, Menu and Hand too, so the aura's row is never left empty. */
    const none = [...bare.matchAll(/\n(:where\(:root\[data-kb-layout='phone'\]\)\s*\.kb-hud\[data-kb-aura='none'\])\s*\{([^}]*)\}/gu)] as RegExpMatchArray[];
    expect(decl(none, '--kb-hud-controls-row')).toBe('1');
    expect(decl(none, '--kb-hud-buttons-row')).toBe('1');
    /* The note's two sentences keep the weights they had in the orbs' row, so the figure and the way out read apart: the figure strong, the way out regular. */
    expect(decl(at('.kb-hud-orbs-note .kb-orbs-over'), 'font-weight')).toBe('var(--kb-glass-weight-strong)');
    expect(decl(at('.kb-hud-orbs-note .kb-orbs-way'), 'font-weight')).toBe('var(--kb-glass-weight-regular)');
  });

  test('the toolbar is under the hand\'s layers: the backdrop, the peek and the drawer on both boards', () => {
    for (const selector of ['.kb-hand-backdrop', '.kb-hand-peek', ':where(:root:not([data-kb-layout=\'phone\'])) .kb-hand-drawer.kb-glass-pane', ':where(:root[data-kb-layout=\'phone\']) .kb-hand-drawer.kb-glass-pane']) {
      expect(tb(), selector).toBeLessThan(zOf(frame, selector));
    }
  });

  test('the toolbar is over the board\'s effects drawn in the page: the graffiti dock (.kb-graffiti-dock)', () => {
    expect(tb()).toBeGreaterThan(zOf(css('instances/divided-world/cards/graffiti/graffiti.css'), '.kb-graffiti-dock.kb-graffiti-dock'));
  });

  /*
   * The design's Layering exceptions (docs/plans/2026-12-06-browser-toolbar-design.md, section 8), by the owner's word of 2026-12-06: the
   * effects that already draw above the HUD fall over the toolbar too. They are named here and no others, so a later effect above the HUD
   * is added to this list on purpose, with the owner's say.
   */
  const aboveTheHud: readonly (readonly [string, string])[] = [
    ['instances/divided-world/cards/whoops/whoops.css', '.kb-whoops-cursor'],
    ['instances/divided-world/cards/whoops/whoops.css', '.kb-whoops-drips'],
  ];
  /* The confetti's canvas places itself with an inline style, not a stylesheet (confetti/canvas.ts, `throwConfetti`; its own test holds that the style is applied), so its z-index is read from that style. */
  const confettiZ = (): number => {
    const z = /'dw-confetti'[\s\S]*?zIndex:\s*'(-?\d+)'/u.exec(css('instances/divided-world/ui/confetti/canvas.ts'));
    if (!z) throw new Error('no inline z-index on the confetti canvas in canvas.ts');
    return Number(z[1]);
  };
  test('the effects that fall over the toolbar are the Layering exceptions: Its Curtains\' confetti and Whoops!\'s cursor and drips, each above the HUD', () => {
    expect(confettiZ(), '.dw-confetti').toBeGreaterThan(zOf(frame, '.kb-hud'));
    for (const [file, selector] of aboveTheHud) expect(zOf(css(file), selector), selector).toBeGreaterThan(zOf(frame, '.kb-hud'));
  });
  test('the toolbar is under the glass that shows over the board: the modal overlay (.kb-overlay), the sheet (.kb-sheet) and the float (.kb-float)', () => {
    expect(tb()).toBeLessThan(zOf(css('engine/ui/base.css'), '.kb-overlay'));
    expect(tb()).toBeLessThan(zOf(css('engine/ui/base.css'), '.kb-sheet'));
    expect(tb()).toBeLessThan(zOf(css('engine/ui/glass/shell.css'), '.kb-float'));
  });

  test('the toolbar is over the page\'s own layers: the armed card\'s tag (.kb-hand-armed)', () => {
    expect(tb()).toBeGreaterThan(zOf(frame, '.kb-hand-armed'));
  });

  test('the frame pads the page by both bars\' height and sets it on the root; the toolbar stands under the title bar', () => {
    const rule = (sheet: string, selector: string) => new RegExp(`${selector.replace(/[.()]/gu, '\\$&')}\\s*\\{([^}]*)\\}`, 'u').exec(sheet.replace(/\/\*[\s\S]*?\*\//gu, ''))?.[1] ?? '';
    expect(rule(frame, ':root:has(.kb-tb)')).toMatch(/--kb-titlebar-height:\s*1\.125rem/u);
    expect(rule(frame, ':root:has(.kb-tb)')).toMatch(/--kb-toolbar-height:\s*3rem;/u);
    /* A plain length, which toolbarHeight() (glass/place.ts) can parse; the two heights are 1.125rem and 1.875rem. */
    expect(rule(frame, ':root:has(.kb-tb)')).toMatch(/scroll-padding-top:\s*calc\(var\(--kb-toolbar-height\) \+ 8px\)/u);
    expect(frame).toMatch(/\.kb-frame\s*\{[^}]*padding-top:\s*var\(--kb-toolbar-height, 0px\)/u);
    expect(toolbar).toMatch(/\.kb-tb\s*\{[^}]*top:\s*var\(--kb-titlebar-height, 0px\)/u);
    expect(toolbar).toMatch(/\.kb-tb\s*\{[^}]*height:\s*1\.875rem/u);
    expect(toolbar).not.toMatch(/height:\s*var\(--kb-toolbar-height/u);
    expect(css('engine/ui/frame/titlebar.css').replace(/\/\*[\s\S]*?\*\//gu, '')).not.toMatch(/--kb-titlebar-height:\s*1\.125rem/u);
    /* On a phone the bar is 1.625rem (26px) and the toolbar's own height is unchanged. */
    expect(/@media \(max-width: 560px\) \{[^@]*?:root:has\(\.kb-tb\)\s*\{[^}]*\}\s*:root:has\(\.kb-tb\)\s*\{([^}]*)\}/u.exec(frame.replace(/\/\*[\s\S]*?\*\//gu, ''))?.[1]).toMatch(/--kb-titlebar-height:\s*1\.625rem/u);
    expect(zOf(frame, '.kb-titlebar')).toBe(tb());
  });

  test('the root\'s --kb-toolbar-height is the title bar\'s height plus the toolbar\'s own, and the phone\'s is the toolbar\'s alone, so the written-out literal cannot drift', () => {
    const strip = (sheet: string) => sheet.replace(/\/\*[\s\S]*?\*\//gu, '');
    const rem = (text: string, name: string) => Number(new RegExp(`${name}:\\s*([\\d.]+)rem`, 'u').exec(text)?.[1]);
    const root = /:root:has\(\.kb-tb\)\s*\{([^}]*)\}/u.exec(strip(frame))![1]!;
    const phoneRoot = /@media \(max-width: 560px\) \{[^@]*?:root:has\(\.kb-tb\)\s*\{([^}]*)\}/u.exec(strip(frame))![1]!;
    const own = Number(/\.kb-tb\s*\{[^}]*?height:\s*([\d.]+)rem/u.exec(strip(toolbar))?.[1]);
    expect(own).toBeGreaterThan(0);
    expect(rem(root, '--kb-toolbar-height')).toBeCloseTo(rem(root, '--kb-titlebar-height') + own, 5);
    expect(rem(phoneRoot, '--kb-toolbar-height')).toBeCloseTo(own, 5);
  });

  test('on a phone (560px and below) the title bar is static, the toolbar sticks at the top, and the toolbar\'s height is its own', () => {
    const phone = (sheet: string) => sheet.replace(/\/\*[\s\S]*?\*\//gu, '').match(/@media \(max-width: 560px\) \{[\s\S]*?\n\}/gu)?.join('\n') ?? '';
    expect(phone(toolbar)).toMatch(/\.kb-tb\s*\{[^}]*position:\s*sticky;[^}]*top:\s*0/u);
    expect(phone(frame)).toMatch(/\.kb-titlebar\s*\{[^}]*position:\s*static/u);
    expect(phone(frame)).toMatch(/:root:has\(\.kb-tb\)\s*\{[^}]*--kb-toolbar-height:\s*1\.875rem/u);
    expect(phone(frame)).toMatch(/\.kb-frame\s*\{[^}]*padding-top:\s*0/u);
  });

});

describe('the toolbar keeps Windows Classic\'s gray in every theme, read from the stylesheets', () => {
  /* The owner's word of 2026-12-06 (docs/plans/2026-12-06-browser-toolbar-design.md, section 2): the face, bevels and navy fill are the same in light and
     dark, with a white Address well and black words, and the page under the toolbar keeps its theme. jsdom has no cascade for a media query, so the
     tokens are resolved per mode from the source and the toolbar's own sheets are read for any use of the page's colors. */
  const css = (f: string) => readFileSync(join(process.cwd(), f), 'utf8');
  const CLASSIC = { '--kb-meter-face': '#d4d0c8', '--kb-meter-lo': '#808080', '--kb-meter-hi': '#fff', '--kb-meter-dark': '#404040', '--kb-meter-fill': '#0a246a', '--kb-tb-white': '#fff', '--kb-tb-black': '#000' };
  const modes = Object.entries(tokensOf(css('engine/ui/tokens.css')));

  test.each(modes)('%s: the face, bevels, fill, white and black resolve to the classic values', (_mode, t) => {
    expect(Object.fromEntries(Object.keys(CLASSIC).map((k) => [k, t[k]]))).toEqual(CLASSIC);
  });

  test('the page\'s own tokens still change with the theme', () => {
    const t = Object.fromEntries(modes);
    expect(t['light']!['--kb-bg']).not.toBe(t['dark']!['--kb-bg']);
  });

  test.each(['engine/ui/frame/toolbar.css', 'engine/ui/frame/throbber.css'])('%s draws from no themed color: not --kb-bg, --kb-fg or a link or rule token', (file) => {
    const sheet = css(file).replace(/\/\*[\s\S]*?\*\//gu, '');
    expect(sheet.match(/var\(--kb-(?:bg|fg|page-bg|rule|link|muted|focus)\b[^)]*\)/gu) ?? []).toEqual([]);
  });

  test('the splash\'s toolbar layout draws from no saved page color either', () => {
    const sheet = css('engine/ui/frame/splash/splash.css').replace(/\/\*[\s\S]*?\*\//gu, '');
    /* The toolbar's rules, up to the window's panel, which is the page ground's own (the board-window plan, Task 7). */
    const layout = sheet.slice(sheet.indexOf('.kb-splash-tb {'), sheet.indexOf('.kb-splash-window,'));
    expect(layout.match(/var\(--kb-splash-(?:bg|fg|page-bg)\)/gu) ?? []).toEqual([]);
  });
});

describe('the vignette', () => {
  test('is one aria-hidden element in the frame, below the HUD in the tree and out of the reading order', () => {
    setup();
    const all = document.querySelectorAll('.kb-vignette');
    expect(all).toHaveLength(1);
    expect(all[0]).toHaveAttribute('aria-hidden', 'true');
    expect(all[0]!.parentElement).toHaveClass('kb-frame');
    expect(all[0]!.textContent).toBe('');
  });
});

describe('the jolt\'s parts', () => {
  test('are the banner, the nav, the page and the footer, and nothing of the HUD or the vignette', async () => {
    setup();
    const marked = [...document.querySelectorAll('[data-kb-jolt]')].map((e) => e.tagName);
    expect(marked).toEqual(['HEADER', 'NAV', 'MAIN', 'FOOTER']);
    expect(document.querySelector('.kb-frame')).not.toHaveAttribute('data-kb-jolt');
    expect(document.querySelector('.kb-vignette')).not.toHaveAttribute('data-kb-jolt');
    const h = await hud();
    expect(h.closest('[data-kb-jolt]')).toBeNull();
    expect(h.querySelector('[data-kb-jolt]')).toBeNull();
  });
});

describe('the banner: the board\'s own', () => {
  test('holds the instance\'s name, then Index and the boards, and nothing of the glass', async () => {
    setup();
    expect(screen.getByRole('banner')).toHaveTextContent('Divided World');
    const nav = screen.getByRole('navigation', { name: 'Main' });
    await waitFor(() => expect(within(nav).getAllByRole('link').map((a) => a.textContent)).toEqual(['Index', 'General', 'The System', 'Search']));
    expect(within(nav).getByRole('link', { name: 'General' })).toHaveAttribute('href', '/b/general');
    expect(screen.queryByRole('button', { name: 'Sign out' })).toBeNull();
    expect(screen.getByRole('main')).toHaveTextContent('page');
  });
  test('the logo\'s accessible name is the site name, and each word of it is its own element (a theme may color every second word)', () => {
    window.history.replaceState(null, '', '/b/general');
    setup();
    const logo = within(screen.getByRole('banner')).getByRole('link', { name: 'Divided World' });
    expect(logo).toHaveClass('kb-logo');
    expect([...logo.children].map((c) => c.textContent)).toEqual(['Divided', 'World']);
    /* Each word carries its own text for the fill a theme lays over it (frame.css, .kb-logo-word::after). */
    expect([...logo.children].map((c) => c.getAttribute('data-kb-text'))).toEqual(['Divided', 'World']);
    expect(logo.textContent).toBe('Divided World');
  });
  test('at / the logo is the name as text, with the same class and words, since a link there would go nowhere (#1569)', () => {
    for (const address of ['/', '/?theme=midnight']) {
      window.history.replaceState(null, '', address);
      const { unmount } = setup();
      const banner = screen.getByRole('banner');
      expect(within(banner).queryByRole('link', { name: 'Divided World' }), address).toBeNull();
      const logo = banner.querySelector('.kb-logo')!;
      expect(logo.tagName, address).toBe('SPAN');
      expect([...logo.children].map((c) => c.getAttribute('data-kb-text')), address).toEqual(['Divided', 'World']);
      unmount();
    }
  });
  test('pressing the logo moves home, where it is text, and focus is on the page as after any move', async () => {
    window.history.replaceState(null, '', '/b/general');
    setup();
    const link = within(screen.getByRole('banner')).getByRole('link', { name: 'Divided World' });
    link.focus();
    await userEvent.click(link);
    await waitFor(() => expect(window.location.pathname).toBe('/'));
    expect(within(screen.getByRole('banner')).queryByRole('link', { name: 'Divided World' })).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole('main'));
  });
  test('each nav link carries its aria-hidden icon and keeps its name', async () => {
    setup();
    const nav = screen.getByRole('navigation', { name: 'Main' });
    await waitFor(() => expect(within(nav).getAllByRole('link')).toHaveLength(4));
    for (const name of ['Index', 'General', 'The System', 'Search']) {
      const link = within(nav).getByRole('link', { name });
      const icons = link.querySelectorAll('svg');
      expect(icons).toHaveLength(1);
      expect(icons[0]).toHaveAttribute('aria-hidden', 'true');
    }
  });
  test('the links are a row of their own under the name, as the Main board draws them, and the phone\'s Boards button stays in the banner', async () => {
    setup();
    const banner = screen.getByRole('banner');
    const nav = screen.getByRole('navigation', { name: 'Main' });
    expect(banner).not.toContainElement(nav);
    expect(banner.compareDocumentPosition(nav) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(banner).toContainElement(screen.getByText('Boards', { selector: '.kb-menu-button .kb-button-label' }).closest('button')!);
  });
  test('signed out, it holds Index and Sign in, and no Sign out', async () => {
    setup(false);
    const nav = screen.getByRole('navigation', { name: 'Main' });
    await act(async () => {});
    expect(within(nav).getAllByRole('link').map((a) => a.textContent)).toEqual(['Index', 'Sign in']);
    expect(screen.queryByText('Sign out')).toBeNull();
  });
  test('its phone button reads Boards and discloses the links, and its name is not the HUD\'s Menu', async () => {
    /* A phone shows it; jsdom lays out the desktop, where it is display: none, so it is read hidden here. */
    setup();
    const boards = screen.getByText('Boards', { selector: '.kb-menu-button .kb-button-label' }).closest('button')!;
    expect(boards).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(boards);
    expect(boards).toHaveAttribute('aria-expanded', 'true');
    expect(within(await hud()).getByRole('button', { name: 'Menu' })).not.toBe(boards);
  });
});

describe('a theme\'s banner toy (docs/plans/2026-12-07-fan-site-banner-plan.md, Task 1)', () => {
  const copy = { siteName: 'X', siteTagline: 'x', shopName: 'S' };
  type Props = { width: number; height: number; random: () => number; clear: readonly { x: number; y: number; width: number; height: number }[] };
  const seen: Props[] = [];
  const Toy = (p: Props) => { seen.push(p); return <button type="button">Toy</button>; };
  const show = (toy?: () => Promise<{ default: typeof Toy }>) => {
    const themes = [
      { key: 'house', name: 'House', href: '/house.css', modes: 'both', preview: {} },
      { key: 'play', name: 'Play', href: '/play.css', modes: 'dark', preview: {}, toy },
    ];
    return render(
      <RouterProvider><KayfaProvider value={{ api: {}, chance: seededChance('frame-test'), instance: { classes: [], cards: [], settings: {} }, ui: { glass: testGlass, copy, licensing: { source: 'https://example.com/source', terms: 'T', credits: [] }, cards: [], themes, frontDoor: { prompt: { title: 'Who?', line: 'A game.' } } }, settings: {} } as unknown as Kayfa}><PlayerProvider api={{ session: async () => ({ signedIn: false, account: null, bar: null, conductAccepted: true }), onSession: () => () => {} } as unknown as KayfaApi}><Frame><p>x</p></Frame></PlayerProvider></KayfaProvider></RouterProvider>,
    );
  };
  const banner = () => document.querySelector('.kb-banner')!;
  beforeEach(() => { seen.length = 0; document.documentElement.setAttribute('data-kb-theme', 'play'); document.documentElement.setAttribute('data-kb-motion', 'full'); });
  afterEach(() => { document.documentElement.removeAttribute('data-kb-theme'); document.documentElement.removeAttribute('data-kb-motion'); });

  test('a theme with a toy mounts it once over the banner, with its size and a source of chance, and marks the banner', async () => {
    show(async () => ({ default: Toy }));
    await waitFor(() => expect(banner()).toHaveAttribute('data-kb-toy'));
    const layer = banner().querySelector('.kb-banner-toy')!;
    expect(layer).toContainElement(screen.getByRole('button', { name: 'Toy' }));
    expect(screen.getAllByRole('button', { name: 'Toy' })).toHaveLength(1);
    const last = seen.at(-1)!;
    expect(typeof last.width).toBe('number');
    expect(typeof last.height).toBe('number');
    const draws = Array.from({ length: 50 }, () => last.random());
    expect(draws.every((n) => n >= 0 && n < 1)).toBe(true);
    expect(new Set(draws).size).toBeGreaterThan(40);
  });
  test('the toy is handed the box of each of the banner\'s own children that has a size, in the layer\'s pixels, and none for its own layer (design, section 11)', async () => {
    const boxes: Record<string, [number, number, number, number]> = {
      'kb-banner-toy': [10, 20, 1000, 140], 'kb-masthead': [40, 30, 300, 50], 'kb-banner-side': [700, 50, 300, 30], 'kb-menu-button': [0, 0, 0, 0],
    };
    const real = Element.prototype.getBoundingClientRect;
    Element.prototype.getBoundingClientRect = function (this: Element) {
      const b = Object.entries(boxes).find(([k]) => this.classList.contains(k))?.[1] ?? [0, 0, 0, 0];
      return { x: b[0], y: b[1], left: b[0], top: b[1], width: b[2], height: b[3], right: b[0] + b[2], bottom: b[1] + b[3], toJSON: () => ({}) } as DOMRect;
    };
    try {
      show(async () => ({ default: Toy }));
      await waitFor(() => expect(banner()).toHaveAttribute('data-kb-toy'));
      expect(seen.at(-1)!.clear).toEqual([{ x: 30, y: 10, width: 300, height: 50 }, { x: 690, y: 30, width: 300, height: 30 }]);
    } finally { Element.prototype.getBoundingClientRect = real; }
  });
  test('a theme with no toy mounts none and leaves the banner unmarked', () => {
    show();
    expect(banner().querySelector('.kb-banner-toy')).toBeNull();
    expect(banner()).not.toHaveAttribute('data-kb-toy');
  });
  test('a toy that fails to load leaves the banner unmarked, drawing its scene', async () => {
    let failed = false;
    show(async () => { failed = true; throw new Error('offline'); });
    await waitFor(() => expect(failed).toBe(true));
    await act(async () => { await Promise.resolve(); });
    expect(banner()).not.toHaveAttribute('data-kb-toy');
    expect(screen.queryByRole('button', { name: 'Toy' })).toBeNull();
  });
  test('a module with no toy in it leaves the banner unmarked, drawing its scene', async () => {
    let loaded = false;
    show((async () => { loaded = true; return {}; }) as unknown as () => Promise<{ default: typeof Toy }>);
    await waitFor(() => expect(loaded).toBe(true));
    await act(async () => { await Promise.resolve(); });
    expect(banner()).not.toHaveAttribute('data-kb-toy');
  });
  test('where motion is reduced the toy is not mounted, so the theme\'s still scene stays', async () => {
    document.documentElement.setAttribute('data-kb-motion', 'reduce');
    let loaded = false;
    show(async () => { loaded = true; return { default: Toy }; });
    await act(async () => { await Promise.resolve(); });
    expect(loaded).toBe(false);
    expect(banner()).not.toHaveAttribute('data-kb-toy');
  });
  test('switching to a theme without the toy takes it away', async () => {
    show(async () => ({ default: Toy }));
    await waitFor(() => expect(banner()).toHaveAttribute('data-kb-toy'));
    act(() => { document.documentElement.setAttribute('data-kb-theme', 'house'); });
    await waitFor(() => expect(banner()).not.toHaveAttribute('data-kb-toy'));
    expect(screen.queryByRole('button', { name: 'Toy' })).toBeNull();
  });
});

describe('the footer ends every board page', () => {
  test('says "Powered by KayfaBB", then the instance\'s badges in its own words, hidden from assistive tech, and links exactly the source and the license page', () => {
    setup();
    const foot = screen.getByRole('contentinfo');
    expect(foot).toHaveTextContent('Powered by KayfaBB');
    const links = [...foot.querySelectorAll('a')];
    expect(links.map((a) => [a.textContent, a.getAttribute('href')])).toEqual([['Source', 'https://example.com/source'], ['License & credits', '/license']]);
    const badges = foot.querySelector('.kb-badges')!;
    expect(badges).toHaveAttribute('aria-hidden', 'true');
    expect([...badges.querySelectorAll('.kb-badge')].map((b) => [...b.children].map((c) => c.textContent))).toEqual([['Game', 'On'], ['Masks', 'On'], ['Kilter', 'Off']]);
    expect(screen.getByRole('main')).not.toContainElement(foot);
    expect(screen.getByRole('main').compareDocumentPosition(foot) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
  test('while a theme with banner art is on, credits the art, linked to the work and its license; another theme credits nothing', () => {
    const credit = { work: 'Animated fire', author: 'A. Painter', source: 'https://example.com/fire', license: 'CC BY-SA 3.0', licenseUrl: 'https://example.com/by-sa' };
    const themes = [
      { key: 'house', name: 'House', href: '/house.css', modes: 'both', preview: {} },
      { key: 'flames', name: 'Flames', href: '/flames.css', modes: 'dark', preview: {}, banner: { moving: '/f.gif', still: '/f.png', height: 56, clear: 40, credit } },
    ];
    const copy = { siteName: 'X', siteTagline: 'x', shopName: 'S' };
    const show = () => render(
      <RouterProvider><KayfaProvider value={{ api: {}, chance: seededChance('frame-test'), instance: { classes: [], cards: [], settings: {} }, ui: { glass: testGlass, copy, licensing: { source: 'https://example.com/source', terms: 'T', credits: [] }, cards: [], themes, frontDoor: { prompt: { title: 'Who?', line: 'A game.' } } }, settings: {} } as unknown as Kayfa}><PlayerProvider api={{ session: async () => ({ signedIn: false, account: null, bar: null, conductAccepted: true }), onSession: () => () => {} } as unknown as KayfaApi}><Frame><p>x</p></Frame></PlayerProvider></KayfaProvider></RouterProvider>,
    );
    document.documentElement.setAttribute('data-kb-theme', 'flames');
    try {
      show();
      const foot = screen.getByRole('contentinfo');
      expect(foot.querySelector('.kb-art-credit')).toHaveTextContent('Banner art: Animated fire by A. Painter, CC BY-SA 3.0');
      expect([...foot.querySelectorAll('.kb-art-credit a')].map((a) => [a.textContent, a.getAttribute('href')])).toEqual([['Animated fire', credit.source], ['CC BY-SA 3.0', credit.licenseUrl]]);
      cleanup();
      document.documentElement.setAttribute('data-kb-theme', 'house');
      show();
      expect(screen.getByRole('contentinfo').querySelector('.kb-art-credit')).toBeNull();
    } finally {
      document.documentElement.removeAttribute('data-kb-theme');
    }
  });
  test('an instance with no badges has the credit alone', () => {
    setup();
    cleanup();
    const copy = { siteName: 'X', siteTagline: 'x', shopName: 'S' };
    render(
      <RouterProvider><KayfaProvider value={{ api: {}, chance: seededChance('frame-test'), instance: { classes: [], cards: [], settings: {} }, ui: { glass: testGlass, copy, licensing: { source: 'https://example.com/source', terms: 'T', credits: [] }, cards: [], frontDoor: { prompt: { title: 'Who?', line: 'A game.' } } }, settings: {} } as unknown as Kayfa}><PlayerProvider api={{ session: async () => ({ signedIn: false, account: null, bar: null, conductAccepted: true }), onSession: () => () => {} } as unknown as KayfaApi}><Frame><p>x</p></Frame></PlayerProvider></KayfaProvider></RouterProvider>,
    );
    expect(screen.getByRole('contentinfo')).toHaveTextContent('Powered by KayfaBB');
    expect(document.querySelector('.kb-badges')).toBeNull();
  });
});

describe('the HUD: the glass, docked at the bottom', () => {
  test('is the Game HUD, with the orbs\' wallet', async () => {
    setup();
    const h = await hud();
    await waitFor(() => expect(within(h).getByRole('img', { name: 'Wallet 2.40 of 6 orbs, 0.85 pending until the next settlement (estimate)' })).toBeInTheDocument());
  });
  test('the character plate: the name, the class tag only its player sees, and the swap', async () => {
    setup();
    const h = await hud();
    await waitFor(() => expect(within(h).getByText('Pipewrench', { selector: '.kb-hud-name' })).toBeInTheDocument());
    expect(within(h).getByText('Heel')).toBeInTheDocument();
    expect(within(h).getByText('Secret')).toBeInTheDocument();
  });
  test('a character with no avatar shows its letter inside the link named "My characters"', async () => {
    setup(true, [mine('a', 'Pipewrench')], <p>page</p>, 'invite', 240, (id) => ({ ...pub(id, id), avatarSquare: null }));
    const link = await within(await hud()).findByRole('link', { name: 'My characters' });
    await waitFor(() => expect(within(link).getByText('P')).toBeInTheDocument());
    expect(link.querySelector('img')).toBeNull();
  });
  test('the swap is "Swap mask" from the width where the Main board\'s layout holds and "Posting as" below it, and it changes the HUD\'s character', async () => {
    /* testGlass's smallest phone size is 16px and its smallest Main board size 20px: 1440 × 16 / 20. */
    const at = boardSwitch(testGlass);
    expect(at).toBe(1152);
    width(at);
    const { unmount } = setup();
    const select = await within(await hud()).findByRole('combobox', { name: 'Swap mask' });
    await waitFor(() => expect(within(select).getAllByRole('option').map((o) => o.textContent)).toEqual(['Pipewrench', 'Mrs. Hooligan']));
    await userEvent.selectOptions(select, 'b');
    expect(localStorage.getItem('kb-hud:acc')).toBe('b');
    expect(window.location.href).not.toContain('b');
    unmount();
    width(at - 1);
    setup();
    expect(await within(await hud()).findByRole('combobox', { name: 'Posting as' })).toBeInTheDocument();
  });
  test.each([[1440, 'main'], [390, 'phone']] as const)('a full wallet with an estimate on top says the figure once and the way out under it, at %i wide', async (px, layout) => {
    width(px);
    setup(true, undefined, undefined, undefined, 600);
    const h = await hud();
    await waitFor(() => expect(h.ownerDocument.documentElement).toHaveAttribute('data-kb-layout', layout));
    await within(h).findByText('+0.85 est. past the cap');
    expect(within(h).getAllByText(/\+0\.85/u)).toHaveLength(1);
    const way = within(h).getAllByText("Spend some before the settlement, or it won't fit.");
    /* On the phone the drawn line is a row of its own, hidden from a screen reader, and the link's name carries the way out once (visually hidden). */
    expect(way).toHaveLength(layout === 'phone' ? 2 : 1);
    const link = within(h).getByRole('link', { name: /^My log/u });
    expect(link).toHaveAccessibleName(/Spend some before the settlement, or it won't fit\./u);
    if (layout === 'phone') {
      const drawn = within(h).getByText('+0.85 est. past the cap');
      expect(link.contains(drawn)).toBe(false);
      expect(drawn.closest('[aria-hidden="true"]')).not.toBeNull();
      expect(drawn.closest('.kb-hud-aura')).toBeNull();
      expect(drawn.closest('.kb-hud-bar')).not.toBeNull();
      expect(link.querySelector('.kb-orbs-note')).toBeNull();
      expect(link.querySelector('.kb-visually-hidden')?.textContent).toMatch(/My log/u);
      /* The way out is drawn inside the note's own region, which is hidden from a screen reader as a whole (the link's name says it), so it is not heard twice. */
      const region = h.querySelector('.kb-hud-orbs-note')!;
      const drawnWay = region.querySelector('.kb-orbs-way')!;
      expect(drawnWay).not.toBeNull();
      expect(drawnWay.closest('[aria-hidden="true"]')).toBe(region);
      expect(region).toHaveAttribute('aria-hidden', 'true');
      /* The cap's sentence, then the way out, with a space between: the link's name does not run them together. */
      expect(link).toHaveAccessibleName(/past the cap\.? Spend/u);
      /* The name is read by a screen reader with a space between the parts; a copy of the link's words (and a reader that joins the spans' text) needs the space itself, so the hidden span opens with one. */
      expect(link.querySelectorAll('.kb-visually-hidden')[1]?.textContent).toBe(` ${WAY_OUT}`);
    } else {
      expect(link.querySelector('.kb-orbs-note')).not.toBeNull();
    }
  });
  test('the note and the way out follow the wallet\'s own cap, not the instance\'s setting, when they differ', async () => {
    width(390);
    /* The wallet is full at its own 600 and an estimate is on top; the instance's setting says 1200, within which nothing would be past it. */
    setup(true, undefined, undefined, undefined, 600, undefined, 1200);
    const h = await hud();
    await waitFor(() => expect(h.ownerDocument.documentElement).toHaveAttribute('data-kb-layout', 'phone'));
    await waitFor(() => expect(h.querySelector('.kb-hud-orbs-note')).not.toBeNull());
    expect(within(h).getByText('+0.85 est. past the cap')).toBeInTheDocument();
    expect(within(h).getByRole('link', { name: /^My log/u })).toHaveAccessibleName(/Spend some/u);
  });
  test('on the phone within the cap there is no note row, no note in the tab and no way out in the link\'s name', async () => {
    width(390);
    setup(true, undefined, undefined, undefined, 240);
    const h = await hud();
    await waitFor(() => expect(h.ownerDocument.documentElement).toHaveAttribute('data-kb-layout', 'phone'));
    const link = await within(h).findByRole('link', { name: /^My log/u });
    await waitFor(() => expect(within(h).getByRole('img', { name: /0\.85 pending/u })).toBeInTheDocument());
    expect(h.querySelector('.kb-hud-orbs-note')).toBeNull();
    expect(h.querySelector('.kb-orbs-note')).toBeNull();
    expect(link).not.toHaveAccessibleName(/Spend some/u);
    expect(link.querySelector('.kb-visually-hidden')?.textContent).toBe('My log: ');
    expect(link.querySelectorAll('.kb-visually-hidden')).toHaveLength(1);
  });
  test('on the phone past the cap with the hand open, the note\'s row is inert with the rest of the bar behind the sheet', async () => {
    width(390);
    setup(true, undefined, undefined, undefined, 600);
    const h = await hud();
    await waitFor(() => expect(h.ownerDocument.documentElement).toHaveAttribute('data-kb-layout', 'phone'));
    const note = await waitFor(() => { const n = h.querySelector('.kb-hud-orbs-note'); expect(n).not.toBeNull(); return n!; });
    expect(note).not.toHaveAttribute('inert');
    await userEvent.click(await within(h).findByRole('button', { name: /^Hand, / }));
    await waitFor(() => expect(h.querySelector('.kb-hud-orbs-note')).toHaveAttribute('inert'));
  });
  test('marks the root with the board\'s layout and the scale the Main board\'s is drawn at, which the stylesheets read', async () => {
    const root = document.documentElement;
    width(1300);
    const { unmount } = setup();
    await hud();
    expect(root).toHaveAttribute('data-kb-layout', 'main');
    expect(Number(root.style.getPropertyValue('--kb-board-scale'))).toBeCloseTo(1300 / 1440, 9);
    unmount();
    expect(root).not.toHaveAttribute('data-kb-layout');
    width(1600);
    const second = setup();
    await hud();
    expect(root).toHaveAttribute('data-kb-layout', 'main');
    expect(root.style.getPropertyValue('--kb-board-scale')).toBe('1');
    second.unmount();
    width(1151);
    setup();
    await hud();
    expect(root).toHaveAttribute('data-kb-layout', 'phone');
    expect(root.style.getPropertyValue('--kb-board-scale')).toBe('1');
  });
  test('the clock says when the next settlement is', async () => {
    setup();
    expect(await within(await hud()).findByText('Next settle')).toBeInTheDocument();
  });
  test('with the settle job stopped the clock says settlement is late, with when it was due; running, it says nothing', async () => {
    setup();
    const running = await hud();
    await within(running).findByText('Next settle');
    expect(within(running).queryByRole('note')).toBeNull();
    cleanup();
    settleLastOk = new Date(Date.now() - 3 * 3_600_000).toISOString();
    setup();
    const note = await within(await hud()).findByRole('note');
    expect(note).toHaveTextContent(/^Settlement is late: it was due at .+ and has not run\. Nothing is lost: every missed window settles when it runs\. The admins can see this\.$/u);
  });
  test('Menu, with Esc as its key, opens the glass at My characters and keeps the board\'s place; it navigates, so it claims no popup', async () => {
    window.history.replaceState(null, '', '/b/general?page=2');
    setup();
    const menu = await within(await hud()).findByRole('button', { name: 'Menu' });
    expect(menu).toHaveAttribute('aria-keyshortcuts', 'Escape');
    expect(menu).not.toHaveAttribute('aria-haspopup');
    /* Its key cap is read by sight; the button's name stays Menu. */
    expect(within(menu).getByText('ESC')).toBeInTheDocument();
    expect(menu).toHaveAccessibleName('Menu');
    await userEvent.click(menu);
    expect(here()).toBe('/characters');
    expect(boardPlace()).toMatchObject({ href: '/b/general?page=2' });
  });
  test('the avatar opens My characters, and the orbs open My log, each keeping the board\'s place', async () => {
    window.history.replaceState(null, '', '/t/abc');
    setup();
    const h = await hud();
    await userEvent.click(await within(h).findByRole('link', { name: 'My characters' }));
    expect(here()).toBe('/characters');
    expect(boardPlace()).toMatchObject({ href: '/t/abc' });
    /* The browser's back out of the glass forgets the place, as every move out does. */
    window.history.replaceState(null, '', '/t/abc');
    act(() => { window.dispatchEvent(new PopStateEvent('popstate')); });
    expect(boardPlace()).toBeNull();
    await userEvent.click(await within(h).findByRole('link', { name: /^My log: Wallet 2\.40/ }));
    expect(here()).toBe('/log');
    expect(boardPlace()).toMatchObject({ href: '/t/abc' });
  });
  test('Esc anywhere on the board opens the menu, but not while typing', async () => {
    window.history.replaceState(null, '', '/b/general');
    setup(true, undefined, <textarea aria-label="Your reply" />);
    await within(await hud()).findByRole('button', { name: 'Menu' });
    await userEvent.click(screen.getByRole('textbox', { name: 'Your reply' }));
    await userEvent.keyboard('{Escape}');
    expect(here()).toBe('/b/general');
    screen.getByRole('textbox', { name: 'Your reply' }).blur();
    await userEvent.keyboard('{Escape}');
    expect(here()).toBe('/characters');
  });
});

describe('Esc and a load', () => {
  /* A board that loads, and a glass page whose load waits on the test: each call is told when its signal is aborted. */
  function loads() {
    const calls: Array<{ readonly signal: AbortSignal; readonly resolve: (d: unknown) => void }> = [];
    let retry: () => void = () => undefined;
    let boardReads = 0;
    function Retry() { retry = useRouterInternals().retry; return null; }
    const routes = [
      { path: '/b/general', load: () => (boardReads++ === 0 ? Promise.resolve('board') : new Promise<unknown>(() => undefined)), render: () => <p>the board</p> },
      { path: '/characters', load: (a: { readonly signal: AbortSignal }) => new Promise<unknown>((resolve) => { calls.push({ signal: a.signal, resolve }); }), render: () => <p>the roster</p> },
    ];
    return { calls, retry: () => retry(), page: <><Retry /><Routes routes={routes} /></> };
  }

  test('an Esc while the load it started is out stops it, and does not start another: the board stays', async () => {
    window.history.replaceState(null, '', '/b/general');
    const { calls, page } = loads();
    setup(true, undefined, page);
    await within(await hud()).findByRole('button', { name: 'Menu' });
    await screen.findByText('the board');
    await userEvent.keyboard('{Escape}');
    expect(calls).toHaveLength(1);
    expect(calls[0]!.signal.aborted).toBe(false);
    await userEvent.keyboard('{Escape}');
    expect(calls).toHaveLength(1);
    expect(calls[0]!.signal.aborted).toBe(true);
    expect(here()).toBe('/b/general');
    expect(screen.getByText('the board')).toBeInTheDocument();
  });

  test('Menu pressed toward a loading page keeps its word, its name and its place and shows one spinner over it, until it lands', async () => {
    window.history.replaceState(null, '', '/b/general');
    const { calls, page } = loads();
    setup(true, undefined, page);
    const menu = await within(await hud()).findByRole('button', { name: 'Menu' });
    await screen.findByText('the board');
    const children = () => Array.from(menu.children).map((c) => c.className);
    const before = children();
    await userEvent.click(menu);
    expect(menu).toHaveAttribute('data-kb-pending');
    expect(menu).toHaveAttribute('aria-busy', 'true');
    expect(menu.querySelectorAll('.kb-hud-wait .kb-spinner')).toHaveLength(1);
    /* The label and the key stay in the button, where they were: only the wait is added, as a layer over them. */
    expect(menu.textContent).toContain('Menu');
    expect(children().slice(0, before.length)).toEqual(before);
    expect(menu.lastElementChild!.className).toContain('kb-hud-wait');
    await act(async () => { calls[0]!.resolve('roster'); });
    await waitFor(() => expect(menu.querySelector('.kb-spinner')).toBeNull());
  });

  test('a silent re-read of the shown page does not take the Esc: it still opens the menu', async () => {
    window.history.replaceState(null, '', '/b/general');
    const { calls, retry, page } = loads();
    setup(true, undefined, page);
    await screen.findByText('the board');
    await within(await hud()).findByRole('button', { name: 'Menu' });
    act(() => retry());
    await userEvent.keyboard('{Escape}');
    /* The Esc was the menu's: it asked for the roster. */
    expect(calls).toHaveLength(1);
  });
});

describe('the hand', () => {
  test('its button names the postcards held, and says open while the drawer is', async () => {
    setup();
    const hand = await screen.findByRole('button', { name: 'Hand, 3 postcards' });
    expect(hand).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(hand);
    expect(hand).toHaveAccessibleName('Hand, 3 postcards, open');
    expect(hand).toHaveAttribute('aria-expanded', 'true');
    /* One card for each kind held, each a button by its name, with how many when more than one. */
    const drawer = screen.getByRole('dialog', { name: 'Your hand' });
    expect(within(drawer).getByRole('button', { name: 'Whoops!, Salty, Cast, common postcard, 2 in hand' })).toBeInTheDocument();
    expect(within(drawer).getByRole('button', { name: 'Stick Around, Sweet, Cast, common postcard' })).toBeInTheDocument();
  });
  test('Esc closes the drawer and returns focus to the hand, and does not open the menu', async () => {
    window.history.replaceState(null, '', '/b/general');
    setup();
    const hand = await screen.findByRole('button', { name: 'Hand, 3 postcards' });
    await userEvent.click(hand);
    hand.blur();
    await userEvent.keyboard('{Escape}');
    expect(hand).toHaveAttribute('aria-expanded', 'false');
    expect(hand).toHaveFocus();
    expect(here()).toBe('/b/general');
  });
  test('the hand is a sheet of its own above the HUD, not inside it, and its close button is an icon named for what it does', async () => {
    /* The Phone board's layout: the Main board's has no sheet, only the cards (engine/ui/frame/frame.css). */
    width(390);
    setup();
    await userEvent.click(await screen.findByRole('button', { name: 'Hand, 3 postcards' }));
    const sheet = screen.getByRole('dialog', { name: 'Your hand' });
    const h = await hud();
    expect(h).not.toContainElement(sheet);
    expect(sheet.compareDocumentPosition(h) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const close = within(sheet).getByRole('button', { name: 'Close the hand' });
    expect(close).toHaveTextContent(/^$/u);
    expect(close.querySelector('svg[aria-hidden="true"]')).not.toBeNull();
  });
  test('the render that closes the hand drawer already holds it shown, inert and hidden from a reader: it is never hidden, even for a commit', async () => {
    document.documentElement.setAttribute('data-kb-motion', 'full');
    setup();
    await userEvent.click(await screen.findByRole('button', { name: 'Hand, 3 postcards' }));
    const drawer = document.querySelector<HTMLElement>('.kb-hand-drawer')!;
    const seen: string[] = [];
    const watch = new MutationObserver((records) => { for (const r of records) seen.push(`${r.attributeName}:${(r.target as HTMLElement).hasAttribute('hidden')}`); });
    watch.observe(drawer, { attributes: true });
    await userEvent.click(screen.getByRole('button', { name: /^Hand, 3 postcards/u }));
    watch.disconnect();
    /* A commit that set `hidden` (to be undone by an effect's re-render) would show here, and would measure the drawer at width 0. */
    expect(seen.filter((s) => s.startsWith('hidden:'))).toEqual([]);
    expect(drawer).not.toHaveAttribute('hidden');
    expect(drawer).toHaveAttribute('inert');
    expect(drawer).toHaveAttribute('aria-hidden', 'true');
    await waitFor(() => expect(drawer).toHaveAttribute('hidden'), { timeout: 3000 });
  });

  test('at full motion the closed hand drawer stays shown, inert and hidden from a reader, until its exit ends; under Off it is hidden at once', async () => {
    document.documentElement.setAttribute('data-kb-motion', 'full');
    setup();
    const hand = await screen.findByRole('button', { name: 'Hand, 3 postcards' });
    await userEvent.click(hand);
    const drawer = document.querySelector<HTMLElement>('.kb-hand-drawer')!;
    expect(drawer).not.toHaveAttribute('hidden');
    await userEvent.click(screen.getByRole('button', { name: /^Hand, 3 postcards/u }));
    expect(drawer).not.toHaveAttribute('hidden');
    expect(drawer).toHaveAttribute('inert');
    expect(drawer).toHaveAttribute('aria-hidden', 'true');
    expect(screen.queryByRole('dialog', { name: 'Your hand' })).toBeNull();
    await waitFor(() => expect(drawer).toHaveAttribute('hidden'), { timeout: 3000 });
    expect(drawer).not.toHaveAttribute('inert');
    document.documentElement.setAttribute('data-kb-motion', 'reduce');
    await userEvent.click(screen.getByRole('button', { name: /^Hand, 3 postcards/u }));
    await userEvent.click(screen.getByRole('button', { name: /^Hand, 3 postcards/u }));
    expect(drawer).toHaveAttribute('hidden');
  });
  test('on the Phone board arming a card puts the sheet away, and the card waits armed in the hand', async () => {
    width(390);
    setup();
    const hand = await screen.findByRole('button', { name: 'Hand, 3 postcards' });
    await userEvent.click(hand);
    /* Stick Around is not the middle card: a pointer press only brings it there, so the press with no pointer (a key, a reader) arms it. */
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Your hand' })).getByRole('button', { name: 'Stick Around, Sweet, Cast, common postcard' }), { detail: 0 });
    expect(document.querySelector('.kb-hand-drawer')).toHaveAttribute('hidden');
    /* The hand button now says the card is armed, and one press puts it back (#80), so the hand is opened again from there. */
    const armed = screen.getByRole('button', { name: 'Armed · Stick Around, press to put it back' });
    expect(armed).toHaveTextContent('Armed · Stick Around');
    await userEvent.click(armed);
    await userEvent.click(screen.getByRole('button', { name: 'Hand, 3 postcards' }));
    expect(within(screen.getByRole('dialog', { name: 'Your hand' })).getAllByRole('button', { name: 'Stick Around, Sweet, Cast, common postcard' })).toHaveLength(1);
  });
  test('on the Phone board an armed card is the hand button\'s words, one press puts it back, and the status line says to press Armed (#80)', async () => {
    width(390);
    setup();
    const hand = await screen.findByRole('button', { name: 'Hand, 3 postcards' });
    await userEvent.click(hand);
    /* Stick Around is not the middle card: a pointer press only brings it there, so the press with no pointer (a key, a reader) arms it. */
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Your hand' })).getByRole('button', { name: 'Stick Around, Sweet, Cast, common postcard' }), { detail: 0 });
    expect(screen.getByRole('status', { name: 'Playing a card' })).toHaveTextContent('Stick Around is armed. Press Play Stick Around on a post, the dashed + mark beside its date, to play it there, or press Armed to put it back.');
    const armed = screen.getByRole('button', { name: 'Armed · Stick Around, press to put it back' });
    expect(armed).not.toHaveAttribute('aria-expanded');
    await userEvent.click(armed);
    expect(screen.getByRole('status', { name: 'Playing a card' })).toHaveTextContent('Stick Around is put back.');
    expect(screen.getByRole('button', { name: 'Hand, 3 postcards' })).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('button', { name: /^Armed/u })).toBeNull();
  });
  test('on the Main board the hand button keeps its words while a card is armed, the hand is put away, and the status line says Esc (#80)', async () => {
    width(1440);
    setup();
    await userEvent.click(await screen.findByRole('button', { name: 'Hand, 3 postcards' }));
    await userEvent.click(within(screen.getByRole('dialog', { name: 'Your hand' })).getByRole('button', { name: 'Stick Around, Sweet, Cast, common postcard' }));
    expect(screen.getByRole('status', { name: 'Playing a card' })).toHaveTextContent('Stick Around is armed. Press Play Stick Around on a post, the dashed + mark beside its date, to play it there, or Esc to put it back.');
    /* Arming put the hand away (the Main board's modal); the button keeps its words, and the armed card stands over it as the peek. */
    expect(screen.getByRole('button', { name: 'Hand, 3 postcards' })).toHaveAttribute('aria-expanded', 'false');
    expect(document.querySelector('.kb-hand-peek')).not.toBeNull();
    expect(screen.queryByRole('button', { name: /^Armed/u })).toBeNull();
  });
  test('Close the hand closes it', async () => {
    width(390);
    setup();
    const hand = await screen.findByRole('button', { name: 'Hand, 3 postcards' });
    await userEvent.click(hand);
    await userEvent.click(within(screen.getByRole('dialog', { name: 'Your hand' })).getByRole('button', { name: 'Close the hand' }));
    expect(hand).toHaveAttribute('aria-expanded', 'false');
    expect(hand).toHaveFocus();
  });
});

describe('signed out and new', () => {
  test('signed out, the HUD holds the instance\'s prompt and line, and no orbs, no Menu and no hand', async () => {
    setup(false);
    const h = await hud();
    await act(async () => {});
    expect(within(h).getByRole('heading', { name: 'Who will you play as?' })).toBeInTheDocument();
    expect(within(h).getByText('A test game, played in masks.')).toBeInTheDocument();
    expect(within(h).getByRole('link', { name: 'Sign in' })).toBeInTheDocument();
    expect(within(h).queryByRole('img')).toBeNull();
    expect(within(h).queryByRole('button')).toBeNull();
    expect(within(h).queryByText('?')).toBeNull();
    expect(h.querySelector('.kb-hud-door-mark')).toBeNull();
  });
  test('signed out, the empty Aura notch has no legend, and the sockets and their line stay', async () => {
    setup(false);
    const h = await hud();
    await act(async () => {});
    const notch = h.querySelector('.kb-hud-aura--empty') as HTMLElement;
    expect(notch).not.toBeNull();
    expect(notch.querySelector('.kb-hud-aura-legend')).toBeNull();
    expect(within(notch).queryByText('Aura')).toBeNull();
    expect(notch.querySelectorAll('.kb-hud-socket')).toHaveLength(6);
    expect(h.querySelector('.kb-hud-door-words')).toContainElement(h.querySelector('.kb-hud-door-title') as HTMLElement);
    expect(h.querySelector('.kb-hud-door-words')).toContainElement(h.querySelector('.kb-hud-door-line') as HTMLElement);
  });
  test('signed out, the HUD is the signed-in HUD\'s frame: the Aura notch with six empty sockets and its line, and Sign in and Register as one row of buttons', async () => {
    setup(false);
    const h = await hud();
    await act(async () => {});
    const notch = h.querySelector('.kb-hud-aura');
    expect(notch).not.toBeNull();
    expect(within(notch as HTMLElement).queryByText('Aura')).toBeNull();
    const sockets = (notch as HTMLElement).querySelectorAll('.kb-hud-socket');
    expect(sockets).toHaveLength(6);
    for (const socket of sockets) expect(socket.closest('[aria-hidden="true"]')).not.toBeNull();
    expect(within(notch as HTMLElement).getByText('Earn reactions to fill your Aura and add effects to posts.')).toBeInTheDocument();
    const row = h.querySelector('.kb-button-row') as HTMLElement;
    expect(within(row).getAllByRole('link').map((a) => [a.textContent, a.getAttribute('data-kb-kind')])).toEqual([['Sign in', 'secondary'], ['Register with an invite', 'primary']]);
    expect(h.querySelector('.kb-hud-plate--cast')).not.toBeNull();
  });
  test('the two buttons tab in the order they are drawn: Sign in then Register on the Main board, Register then Sign in on the Phone board', async () => {
    width(1600);
    const main = setup(false);
    const names = async () => within((await hud()).querySelector('.kb-button-row') as HTMLElement).getAllByRole('link').map((a) => a.textContent);
    await act(async () => {});
    expect(await names()).toEqual(['Sign in', 'Register with an invite']);
    main.unmount();
    width(1151);
    setup(false);
    await act(async () => {});
    expect(await names()).toEqual(['Register with an invite', 'Sign in']);
  });
  test.each([
    ['invite', '/b/general?page=3', 'Register with an invite', '/register?next=%2Fb%2Fgeneral%3Fpage%3D3', 'No invite? Ask someone who plays.'],
    ['open', '/b/general?page=3', 'Register', '/register?next=%2Fb%2Fgeneral%3Fpage%3D3', null],
    ['closed', '/b/general?page=3', null, null, 'Registration is closed for now.'],
    ['invite', '/', 'Register with an invite', '/register', 'No invite? Ask someone who plays.'],
  ] as const)('signed out in %s mode at %s, the HUD offers %s', async (mode, at, register, registerTo, line) => {
    window.history.replaceState(null, '', at);
    setup(false, [], <p>page</p>, mode);
    const h = await hud();
    await act(async () => {});
    const to = at === '/' ? '/sign-in' : '/sign-in?next=%2Fb%2Fgeneral%3Fpage%3D3';
    expect(within(h).getByRole('link', { name: 'Sign in' })).toHaveAttribute('href', to);
    if (register === null) expect(within(h).queryByRole('link', { name: /^Register/ })).toBeNull();
    else expect(within(h).getByRole('link', { name: register })).toHaveAttribute('href', registerTo);
    if (line === null) expect(within(h).queryByText(/No invite|closed/)).toBeNull();
    else expect(within(h).getByText(line)).toBeInTheDocument();
    // The row's links are the drawn buttons in the mode, and the note (when there is one) is a sibling of the row under it, inside the actions.
    const actions = h.querySelector('.kb-hud-door-actions') as HTMLElement;
    expect(within(actions).getAllByRole('link').map((a) => a.textContent)).toEqual(register === null ? ['Sign in'] : expect.arrayContaining(['Sign in', register]));
    expect(h.querySelector('.kb-hud-door-join') === null).toBe(register === null);
    expect(h.querySelector('.kb-hud-door-note') === null).toBe(line === null);
    if (line !== null) expect(actions).toContainElement(h.querySelector('.kb-hud-door-note') as HTMLElement);
    expect(h.querySelector('.kb-hud-door-in')?.getAttribute('data-kb-kind')).toBe(register === null ? 'primary' : 'secondary');
  });
  test('signed in, none of the front door shows in the HUD', async () => {
    setup(true);
    const h = await hud();
    await screen.findByRole('button', { name: 'Hand, 3 postcards' });
    expect(within(h).queryByText('Who will you play as?')).toBeNull();
    expect(within(h).queryByText('A test game, played in masks.')).toBeNull();
    expect(within(h).queryByRole('link', { name: /^Register/ })).toBeNull();
    expect(within(h).queryByRole('link', { name: 'Sign in' })).toBeNull();
    expect(within(h).queryByText(/No invite|Registration is closed/)).toBeNull();
  });
  test('a player whose characters could not be read is told so and offered Try again, not told to make one', async () => {
    setup(true, 'fails');
    const h = await hud();
    expect(await within(h).findByText('Your characters couldn\'t be loaded.')).toBeInTheDocument();
    expect(within(h).getByRole('button', { name: 'Try again' })).toBeInTheDocument();
    expect(within(h).queryByRole('link', { name: 'Make a character' })).toBeNull();
  });
  test('a player with no character that can act is told how to make one', async () => {
    setup(true, []);
    const h = await hud();
    await waitFor(() => expect(within(h).getByRole('link', { name: 'Make a character' })).toBeInTheDocument());
  });
});

describe('from the Task 3 quality review', () => {
  test('the hand button controls a drawer that is always there, hidden while closed', async () => {
    setup();
    const hand = await screen.findByRole('button', { name: 'Hand, 3 postcards' });
    const drawer = document.getElementById(hand.getAttribute('aria-controls')!);
    expect(drawer).not.toBeNull();
    expect(drawer).toHaveAttribute('hidden');
  });
  test('an Esc another control has already handled leaves the drawer, focus and the page alone', async () => {
    window.history.replaceState(null, '', '/b/general');
    setup();
    const hand = await screen.findByRole('button', { name: 'Hand, 3 postcards' });
    await userEvent.click(hand);
    const other = document.createElement('input');
    other.type = 'checkbox';
    document.body.append(other);
    other.addEventListener('keydown', (e) => { if (e.key === 'Escape') e.preventDefault(); });
    other.focus();
    await userEvent.keyboard('{Escape}');
    expect(hand).toHaveAttribute('aria-expanded', 'true');
    expect(other).toHaveFocus();
    expect(here()).toBe('/b/general');
    other.remove();
  });
  test('moving to another page puts focus at the top of the new page', async () => {
    setup();
    await userEvent.click(await screen.findByRole('link', { name: 'General' }));
    expect(screen.getByRole('main')).toHaveFocus();
  });
  test('a page that put focus inside itself as it arrived keeps it: the frame takes focus only where the page left none', async () => {
    /* The page's effects run before the frame's, as a screen that came with the move does (a spun thread's ORIGIN box). */
    function Placing() {
      const path = useLocation().path;
      const box = useRef<HTMLButtonElement>(null);
      useEffect(() => { if (path === '/b/general') box.current?.focus(); }, [path]);
      return <button ref={box} type="button">placed</button>;
    }
    setup(true, undefined, <Placing />);
    await userEvent.click(await screen.findByRole('link', { name: 'General' }));
    expect(screen.getByRole('button', { name: 'placed' })).toHaveFocus();
  });
});

describe('the measured HUD height', () => {
  /* What sits above the HUD reads --kb-hud-measured, so it is set from the HUD's real height and kept right as that changes. */
  const measured = () => document.documentElement.style.getPropertyValue('--kb-hud-measured');
  let height = 57.2;
  let tell: () => void = () => {};
  let disconnected = 0;
  beforeEach(() => {
    height = 57.2;
    disconnected = 0;
    /* The HUD's observer is not the only one on the page (the calm regions in it watch their own boxes): a resize is told to all of them. */
    const told: (() => void)[] = [];
    tell = () => told.forEach((cb) => cb());
    vi.stubGlobal('ResizeObserver', class { constructor(cb: () => void) { told.push(cb); } observe() {} unobserve() {} disconnect() { disconnected += 1; } });
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(() => ({ height, left: 0, width: 0, top: 0, bottom: height }) as DOMRect);
  });

  test('is set when the HUD mounts, follows it as it resizes, and is removed when it unmounts', async () => {
    const { unmount } = setup();
    await hud();
    expect(measured()).toBe('58px');
    height = 96;
    act(() => tell());
    expect(measured()).toBe('96px');
    unmount();
    expect(measured()).toBe('');
    expect(disconnected).toBeGreaterThanOrEqual(1);
  });
});

describe('the tab\'s points on the scaled Main board', () => {
  /*
   * The HUD is drawn at the board's scale (CSS zoom), so the aura's box, measured in the window,
   * is divided by the zoom to give the tab's points in the HUD's own px. Where a browser draws the
   * zoom but has no currentCSSZoom (older Safari), the board's scale is the zoom; reading it as 1
   * would put the tab short of the aura by the scale. jsdom has no currentCSSZoom, so it is that
   * browser here.
   */
  test('are the aura\'s edges in the HUD\'s own px, divided by the board\'s scale where currentCSSZoom is undefined', async () => {
    width(1296);
    let tell: () => void = () => {};
    vi.stubGlobal('ResizeObserver', class { constructor(cb: () => void) { tell = cb; } observe() {} unobserve() {} disconnect() {} });
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      if (this.classList.contains('kb-hud-aura')) return { left: 450, width: 452 * 0.9, top: 0, height: 100, bottom: 100, right: 450 + 452 * 0.9 } as DOMRect;
      if (this.classList.contains('kb-hud')) return { left: 0, width: 1296, top: 0, height: 190, bottom: 190, right: 1296 } as DOMRect;
      return { left: 0, width: 0, top: 0, height: 0, bottom: 0, right: 0 } as DOMRect;
    });
    setup();
    const h = await hud();
    expect((h as HTMLElement & { currentCSSZoom?: number }).currentCSSZoom).toBeUndefined();
    /* The aura comes with the session; its box resizing is what the HUD hears. */
    await waitFor(() => expect(h.querySelector('.kb-hud-aura')).not.toBeNull());
    act(() => tell());
    /* 450 / 0.9 = 500 and (450 + 406.8) / 0.9 = 952, each 20px wider for the tab's top and 28px more for its slopes. */
    expect([h.style.getPropertyValue('--tab-a'), h.style.getPropertyValue('--tab-b'), h.style.getPropertyValue('--tab-c'), h.style.getPropertyValue('--tab-d')]).toEqual(['452px', '480px', '972px', '1000px']);
  });
});

describe('from the Task 1.4 reviews', () => {
  test('a held Esc (its repeats) and an Esc that ends an IME composition do not open the menu', async () => {
    window.history.replaceState(null, '', '/b/general');
    setup();
    await within(await hud()).findByRole('button', { name: 'Menu' });
    fireEvent.keyDown(document.body, { key: 'Escape', repeat: true });
    expect(here()).toBe('/b/general');
    fireEvent.keyDown(document.body, { key: 'Escape', isComposing: true });
    expect(here()).toBe('/b/general');
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(here()).toBe('/characters');
  });
  test('a modified click on the avatar or the orbs opens as the browser would, and moves nothing here', async () => {
    window.history.replaceState(null, '', '/t/abc');
    setup();
    const h = await hud();
    const avatar = await within(h).findByRole('link', { name: 'My characters' });
    const orbs = await within(h).findByRole('link', { name: /^My log: / });
    for (const link of [avatar, orbs]) {
      for (const mod of [{ ctrlKey: true }, { metaKey: true }, { shiftKey: true }, { altKey: true }, { button: 1 }]) {
        fireEvent.click(link, mod);
        expect(here()).toBe('/t/abc');
      }
    }
  });
  test('every way into the glass keeps the board\'s place: Make a character, and Sign in in the HUD and the banner', async () => {
    window.history.replaceState(null, '', '/b/general?page=3');
    const { unmount } = setup(true, []);
    await userEvent.click(await within(await hud()).findByRole('link', { name: 'Make a character' }));
    expect(boardPlace()).toMatchObject({ href: '/b/general?page=3' });
    unmount();
    for (const where of ['hud', 'banner'] as const) {
      forgetBoard();
      window.history.replaceState(null, '', '/b/general?page=3');
      const view = setup(false);
      const scope = where === 'hud' ? await hud() : screen.getByRole('navigation', { name: 'Main' });
      await userEvent.click(await within(scope).findByRole('link', { name: 'Sign in' }));
      expect(boardPlace()).toMatchObject({ href: '/b/general?page=3' });
      view.unmount();
    }
  });
  test('the hand, opened from the keyboard, takes focus to its first card; Tab reaches Close the hand', async () => {
    width(390);
    setup();
    const hand = await screen.findByRole('button', { name: 'Hand, 3 postcards' });
    hand.focus();
    await userEvent.keyboard('{Enter}');
    const drawer = screen.getByRole('dialog', { name: 'Your hand' });
    /* The dialog puts the keyboard on a card (the first), not on the sheet itself. */
    expect(drawer.querySelector('li.kb-hand-card > button')).toHaveFocus();
    const close = within(drawer).getByRole('button', { name: 'Close the hand' });
    for (let i = 0; i < 8 && document.activeElement !== close; i++) await userEvent.tab();
    expect(close).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    expect(hand).toHaveAttribute('aria-expanded', 'false');
    expect(hand).toHaveFocus();
  });
});

describe('the HUD\'s hidden mark', () => {
  test('shows for a hidden HUD mask, in words a screen reader reads, and not for a shown one', async () => {
    setup(true, [{ ...mine('a', 'Pipewrench'), presenceHidden: true }]);
    const tag = await screen.findByText('Hidden', { selector: '.kb-hud-hidden [aria-hidden]' });
    expect(tag.closest('.kb-hud-class-line')).not.toBeNull();
    expect(tag).toHaveAttribute('aria-hidden', 'true');
    /* A Tag (the glass screens plan, Task 8): the outline tone, skewed as a tag, its words upright. */
    expect(tag.closest('.kb-hud-hidden')).toHaveClass('kb-glass-tag', 'kb-glass-skew-tag');
    expect(tag.closest('.kb-hud-hidden')).toHaveAttribute('data-kb-tone', 'outline');
    expect(screen.getByText('hidden from online lists')).toBeInTheDocument();
    cleanup();
    setup(true, [mine('a', 'Pipewrench')]);
    await screen.findByText('Pipewrench', { selector: '.kb-hud-name' });
    expect(screen.queryByText('Hidden', { selector: '.kb-hud-hidden [aria-hidden]' })).toBeNull();
  });
  test('on the phone, whose HUD has no name line, the mark stands beside the mask it names', async () => {
    width(boardSwitch(testGlass) - 1);
    setup(true, [{ ...mine('a', 'Pipewrench'), presenceHidden: true }]);
    const select = await within(await hud()).findByRole('combobox', { name: 'Posting as' });
    const tag = await screen.findByText('Hidden', { selector: '.kb-hud-hidden [aria-hidden]' });
    expect(tag.closest('.kb-hud-swap')).toBe(select.closest('.kb-hud-swap'));
    expect(screen.getAllByText('hidden from online lists')).toHaveLength(1);
  });
});

describe('the HUD\'s Alerts button and the toasts (the alerts plan, Task 10)', () => {
  const alertsLink = async () => within(await hud()).findByRole('link', { name: /^Alerts/ });
  const quoted = (id: string) => ({ id, kind: 'quote' as const, sub: null, act: null, character: null, at: '2026-10-31T08:00:00Z' });

  test('is a link to Alerts that names itself plainly at none, and shows no count', async () => {
    setup();
    const link = await alertsLink();
    await waitFor(() => expect(alerts.reads).toBeGreaterThan(0));
    expect(link).toHaveAccessibleName('Alerts');
    expect(link).toHaveAttribute('href', '/alerts');
    expect(link.querySelector('.kb-hud-alerts-count')).toBeNull();
  });

  test('Alerts, Menu and Hand take the lit state, Hand as a spend filled at rest, and the orbs link as the ready tone (the glass screens plan, Task 8)', async () => {
    setup();
    const link = await alertsLink();
    expect(link).toHaveClass('kb-glass-lit');
    expect(link).not.toHaveAttribute('data-kb-tone');
    const bar = await hud();
    expect(within(bar).getByRole('button', { name: 'Menu' })).toHaveClass('kb-glass-lit');
    const hand = within(bar).getByRole('button', { name: /^Hand, / });
    expect(hand).toHaveClass('kb-glass-lit');
    expect(hand).toHaveAttribute('data-kb-tone', 'salty');
    const orbs = await within(bar).findByRole('link', { name: /^My log/ });
    expect(orbs).toHaveClass('kb-glass-lit');
    expect(orbs).toHaveAttribute('data-kb-tone', 'ready');
  });

  test('on the Main board it sits with the clock, over Hand, and Menu and Hand are where they were', async () => {
    width(1440);
    setup();
    const link = await alertsLink();
    const side = link.closest('.kb-hud-side')!;
    expect(side.querySelector('.kb-hud-clock')).not.toBeNull();
    expect(link.compareDocumentPosition(side.querySelector('.kb-hud-actions')!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(side.querySelector<HTMLElement>('.kb-hud-actions')!).getAllByRole('button').map((b) => b.className.split(' ')[0])).toEqual(['kb-hud-menu', 'kb-hud-hand']);
  });

  test('pressed toward a loading page it keeps its name and its parts and shows one spinner over them, until it lands', async () => {
    window.history.replaceState(null, '', '/b/general');
    alerts.unread = 3;
    const calls: Array<(d: unknown) => void> = [];
    const routes = [
      { path: '/b/general', render: () => <p>the board</p> },
      { path: '/alerts', load: () => new Promise<unknown>((resolve) => { calls.push(resolve); }), render: () => <p>the alerts</p> },
    ];
    setup(true, undefined, <Routes routes={routes} />);
    const link = await alertsLink();
    const parts = () => Array.from(link.children).map((c) => c.className);
    const before = parts();
    await userEvent.click(link);
    expect(link).toHaveAttribute('data-kb-pending');
    expect(link).toHaveAttribute('aria-busy', 'true');
    expect(link).toHaveAccessibleName('Alerts 3 new');
    expect(link.querySelectorAll('.kb-hud-wait .kb-spinner')).toHaveLength(1);
    expect(parts().slice(0, before.length)).toEqual(before);
    expect(link.lastElementChild!.className).toContain('kb-hud-wait');
    await act(async () => { calls[0]!('alerts'); });
    await waitFor(() => expect(link.querySelector('.kb-spinner')).toBeNull());
  });

  test('on the Phone board it is a bell between "Posting as" and Menu', async () => {
    width(boardSwitch(testGlass) - 1);
    setup();
    const link = await alertsLink();
    const picker = await within(await hud()).findByRole('combobox', { name: 'Posting as' });
    const menu = within(await hud()).getByRole('button', { name: 'Menu' });
    expect(picker.compareDocumentPosition(link) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(link.compareDocumentPosition(menu) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(link.querySelector('svg.kb-hud-bell')).not.toBeNull();
  });

  test('the count is what is new, named for a screen reader, and "9+" at the bound', async () => {
    alerts.unread = 3;
    const { unmount } = setup();
    const link = await alertsLink();
    await waitFor(() => expect(link).toHaveAccessibleName('Alerts 3 new'));
    expect(link.querySelector('.kb-hud-alerts-count')).toHaveTextContent('3');
    unmount();
    alerts.unread = ALERTS_UNREAD_BOUND;
    setup();
    const bound = await alertsLink();
    await waitFor(() => expect(bound).toHaveAccessibleName('Alerts 9+ new'));
    expect(bound.querySelector('.kb-hud-alerts-count')).toHaveTextContent('9+');
  });

  test('the count is read again on each page', async () => {
    alerts.unread = 1;
    setup(true, undefined, <Link to="/b/general">go</Link>);
    await waitFor(() => expect(screen.getByRole('link', { name: 'Alerts 1 new' })).toBeInTheDocument());
    alerts.unread = 4;
    await userEvent.click(screen.getByRole('link', { name: 'go' }));
    await waitFor(() => expect(screen.getByRole('link', { name: 'Alerts 4 new' })).toBeInTheDocument());
  });

  test('the count is read again when an alert arrives, and the account\'s channel is opened once', async () => {
    setup();
    await alertsLink();
    await waitFor(() => expect(alerts.account).not.toBeNull());
    alerts.unread = 2;
    await act(async () => { alerts.account!.onAlert?.({ ...quoted('q1'), kind: 'hint', sub: 'leading:x' }); });
    await waitFor(() => expect(screen.getByRole('link', { name: 'Alerts 2 new' })).toBeInTheDocument());
    expect(alerts.subscribed).toBe(1);
  });

  test('boot\'s alertsSeenAt is the toasts\' mark: an alert at or before it does not toast, a later one does, and both count', async () => {
    const chars = [mine('a', 'Pipewrench'), mine('b', 'Mrs. Hooligan', 'face')];
    const boot = { preferences: { alertsSeenAt: '2026-10-31T08:00:00Z' }, unread: 0, faces: chars.map((c) => pub(c.id, c.id)), characters: chars, boards: [], nextSettlementAt: '2026-10-31T08:17:00Z', lastSettledAt: null, newestSettlement: null, settings: {}, account: 'acc', wallet: { balance: 240, cap: 600 }, cards: [], admin: false } as unknown as Boot;
    setup(true, chars, <p>page</p>, 'invite', 240, (id) => pub(id, id), 600, boot);
    await alertsLink();
    await waitFor(() => expect(alerts.account).not.toBeNull());
    await act(async () => { alerts.account!.onAlert?.(quoted('old')); });
    await act(async () => { await new Promise((r) => setTimeout(r, 60)); });
    expect(screen.queryByRole('article')).toBeNull();
    await act(async () => { alerts.account!.onAlert?.({ ...quoted('new'), at: '2026-10-31T08:00:01Z' }); });
    expect(await screen.findByRole('article')).toHaveTextContent('your post was quoted');
    expect(screen.getAllByRole('article')).toHaveLength(1);
  });

  test('signed out there is no Alerts button and no channel', async () => {
    setup(false);
    await act(async () => {});
    expect(screen.queryByRole('link', { name: /^Alerts/ })).toBeNull();
    expect(alerts.subscribed).toBe(0);
  });

  test('an alert that arrives toasts above the HUD, waits while the hand is open and rises when it closes', async () => {
    width(390);
    setup();
    await alertsLink();
    await waitFor(() => expect(alerts.account).not.toBeNull());
    await act(async () => { alerts.account!.onAlert?.(quoted('q1')); });
    const toast = await screen.findByRole('article');
    expect(toast).toHaveTextContent('your post was quoted');
    expect(within(await hud()).queryByRole('article')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: /^Hand, 3 postcards/ }));
    await waitFor(() => expect(screen.queryByRole('article')).toBeNull());
    await act(async () => { alerts.account!.onAlert?.(quoted('q2')); });
    expect(screen.queryByRole('article')).toBeNull();
    await userEvent.click(within(screen.getByRole('dialog', { name: 'Your hand' })).getByRole('button', { name: 'Close the hand' }));
    expect(await screen.findAllByRole('article')).toHaveLength(2);
  });

  test('a toast that leaves with focus on it gives focus to the Alerts button', async () => {
    setup();
    const link = await alertsLink();
    await waitFor(() => expect(alerts.account).not.toBeNull());
    await act(async () => { alerts.account!.onAlert?.(quoted('q1')); });
    const dismiss = within(await screen.findByRole('article')).getByRole('button', { name: 'Dismiss' });
    dismiss.focus();
    await userEvent.click(dismiss);
    expect(link).toHaveFocus();
    await waitFor(() => expect(screen.queryByRole('article')).toBeNull());
  });

  describe('Menu on the Phone board', () => {
    test('is always its glyph, still named Menu, however long the mask\'s name or wide the picker', async () => {
      vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
        const w = this.classList.contains('kb-hud-name-probe') ? 400 : this.classList.contains('kb-hud-select') ? 400 : 0;
        return { width: w, height: 48, left: 0, top: 0, right: w, bottom: 48 } as DOMRect;
      });
      width(boardSwitch(testGlass) - 1);
      setup();
      const menu = await within(await hud()).findByRole('button', { name: 'Menu' });
      expect(menu.querySelector('.kb-hud-menu-glyph')).not.toBeNull();
      expect(menu).toHaveAccessibleName('Menu');
    });

    test('is its glyph again on coming back from the glass, as it was before it was pressed', async () => {
      width(boardSwitch(testGlass) - 1);
      setup();
      const menu = await within(await hud()).findByRole('button', { name: 'Menu' });
      expect(menu.querySelector('.kb-hud-menu-glyph')).not.toBeNull();
      await userEvent.click(menu);
      expect(within(await hud()).getByRole('button', { name: 'Menu' }).querySelector('.kb-hud-menu-glyph')).not.toBeNull();
    });

    test('the Main board\'s Menu is always its word', async () => {
      width(1440);
      setup();
      const menu = await within(await hud()).findByRole('button', { name: 'Menu' });
      expect(menu.querySelector('.kb-hud-menu-glyph')).toBeNull();
      expect(menu).toHaveTextContent('Menu');
      expect(document.querySelector('.kb-hud-name-probe')).toBeNull();
    });
  });
});

describe('the frame while a page opens', () => {
  test('main is busy and the frame carries the loading mark exactly while a click\'s load is out', async () => {
    let answer!: (doc: unknown) => void;
    const page = (
      <Routes routes={[
        { path: '/', render: () => <Link to="/slow">slow</Link> },
        { path: '/slow', load: () => new Promise<unknown>((r) => { answer = r; }), render: () => <p>slow page</p> },
      ]} />
    );
    setup(true, undefined, page);
    const frame = () => document.querySelector('.kb-frame')!;
    const main = () => screen.getByRole('main');
    expect(main()).not.toHaveAttribute('aria-busy');
    expect(frame()).not.toHaveAttribute('data-kb-loading');
    fireEvent.click(await screen.findByRole('link', { name: 'slow' }));
    await waitFor(() => expect(main()).toHaveAttribute('aria-busy', 'true'));
    expect(frame()).toHaveAttribute('data-kb-loading');
    await act(async () => { answer('ok'); });
    await screen.findByText('slow page');
    expect(main()).not.toHaveAttribute('aria-busy');
    expect(frame()).not.toHaveAttribute('data-kb-loading');
  });
});

describe('search in the banner (the search plan, Task 6)', () => {
  const banner = () => screen.getByRole('banner');
  const hostLine = () => document.querySelector('.kb-tagline');
  beforeEach(() => { window.history.replaceState(null, '', '/'); });

  test('signed in, the banner holds the search box under the host line (which stays), and the boards bar ends in Search with its magnifier', async () => {
    setup();
    expect(await within(banner()).findByRole('combobox', { name: 'Search the boards' })).toBeInTheDocument();
    expect(hostLine()).toHaveTextContent('dw.gripe');
    const nav = screen.getByRole('navigation', { name: 'Main' });
    const link = await within(nav).findByRole('link', { name: 'Search' });
    expect(link).toHaveAttribute('href', '/search');
    expect(link.parentElement).toBe(within(nav).getAllByRole('listitem').at(-1));
    expect(link.querySelector('svg[aria-hidden="true"]')).not.toBeNull();
    expect(within(banner()).getByRole('button', { name: 'Search' })).toHaveAttribute('data-kb-accent', 'search');
  });
  test('on /search the box is gone (the page has its own keyword field) and the host line shows', async () => {
    window.history.replaceState(null, '', '/search');
    setup();
    expect(await within(screen.getByRole('navigation', { name: 'Main' })).findByRole('link', { name: 'Search' })).toHaveAttribute('aria-current', 'page');
    expect(within(banner()).queryByRole('combobox')).toBeNull();
    expect(hostLine()).toHaveTextContent('dw.gripe');
    expect(within(screen.getByRole('navigation', { name: 'Main' })).getByRole('link', { name: 'Search' })).toHaveAttribute('aria-current', 'page');
  });
  test('signed out there is no box and no link', async () => {
    setup(false);
    await act(async () => {});
    expect(within(banner()).queryByRole('combobox')).toBeNull();
    expect(screen.queryByRole('link', { name: 'Search' })).toBeNull();
    expect(hostLine()).toHaveTextContent('dw.gripe');
  });
  test('suggests threads, characters and boards, and a choice goes where it says', async () => {
    const user = userEvent.setup();
    const { api } = setup();
    await user.type(await within(banner()).findByRole('combobox'), 'wari');
    await screen.findByRole('option', { name: /Wario Ware tier list/ });
    expect(api.suggest).toHaveBeenCalledWith('wari', expect.objectContaining({ most: 5 }));
    expect(screen.getByRole('option', { name: /Search posts for/ })).toBeInTheDocument();
    await user.click(screen.getByRole('option', { name: /Wario Ware tier list/ }));
    expect(here()).toBe('/t/t-1');
  });
  test('a board goes to the board, a character opens a search of their posts', async () => {
    const user = userEvent.setup();
    setup();
    const box = await within(banner()).findByRole('combobox');
    await user.type(box, 'wari');
    await user.click(await screen.findByRole('option', { name: /^General$/ }));
    expect(here()).toBe('/b/general');
    await user.clear(box);
    await user.type(box, 'wari');
    await user.click(await screen.findByRole('option', { name: /Waribob/ }));
    expect(here()).toBe('/search?author=c-9');
  });
  test('Enter searches posts for what was typed', async () => {
    const user = userEvent.setup();
    setup();
    await user.type(await within(banner()).findByRole('combobox'), 'green shell{Enter}');
    expect(here()).toBe('/search?q=green+shell');
  });
  test('a Search button beside the box does what Enter does: it searches for the typed words, or opens the plain page', async () => {
    const user = userEvent.setup();
    setup();
    const form = await within(banner()).findByRole('search');
    await user.type(within(form).getByRole('combobox'), 'green shell');
    await user.click(within(form).getByRole('button', { name: 'Search' }));
    expect(here()).toBe('/search?q=green+shell');
  });
  test('the Search button with nothing typed opens the plain search page', async () => {
    const user = userEvent.setup();
    setup();
    await user.click(await within(await within(banner()).findByRole('search')).findByRole('button', { name: 'Search' }));
    expect(here()).toBe('/search');
  });
  test('the banner is axe clean with its list open', async () => {
    const user = userEvent.setup();
    const { unmount } = setup();
    await user.type(await within(banner()).findByRole('combobox'), 'wari');
    await screen.findByRole('option', { name: /Wario Ware tier list/ });
    const found = await axeViolations(banner());
    expect(found, describeViolations(found)).toEqual([]);
    unmount();
  });
});

/* The HUD's "Secret" opens the one Reveal (the HUD reveal plan, Task 4), on the thread the player is reading. */
describe('the HUD opens the Reveal, and says when a class is public', () => {
  class Observer { observe() {} unobserve() {} disconnect() {} takeRecords() { return []; } }
  const RevealWorld = () => {
    const fake = buildWorld();
    const me = fake.seed.account('me');
    const other = fake.seed.account('other');
    const pipe = fake.seed.character(me, 'Pipewrench', 'face', { at: Date.parse('2026-10-01T12:00:00Z') });
    const stranger = fake.seed.character(other, 'Stranger', 'heel', { at: Date.parse('2026-10-01T12:00:00Z') });
    const { thread } = fake.seed.thread('general', stranger, 'The tea thread', 'Who keeps reacting?');
    fake.signInAs(me);
    localStorage.setItem(hudKey(me), pipe);
    return { fake, me, pipe, thread };
  };
  type RW = ReturnType<typeof RevealWorld>;
  const Refresh = () => { const { refresh } = usePlayer(); return <button type="button" onClick={() => void refresh()}>Refresh the player</button>; };
  const onThread = async (w: RW) => {
    renderIn(w.fake, <Frame><Refresh /><LoadedThread thread={w.thread} /></Frame>, { path: `/t/${w.thread}` });
    await screen.findByRole('article', { name: /^Post 1 /u });
  };
  const off = async (w: RW) => {
    renderIn(w.fake, <Frame><Refresh /><p>page</p></Frame>, { path: '/' });
    await screen.findByText('Pipewrench', { selector: '.kb-hud-name' });
  };
  const lineButton = () => screen.findByRole('button', { name: 'Secret: no other player sees this. Reveal Pipewrench\'s class' });
  const generalId = async (w: RW) => (await w.fake.boards()).find((b) => b.slug === 'general')!.id;

  beforeEach(() => { vi.stubGlobal('IntersectionObserver', Observer); Element.prototype.scrollIntoView = vi.fn(); });

  test('on a thread, the line is a button that opens the Reveal on that thread, and the reveal lands there', async () => {
    const w = RevealWorld();
    await onThread(w);
    const button = await lineButton();
    expect(button).toHaveTextContent('Secret');
    await userEvent.click(button);
    const dialog = await screen.findByRole('dialog', { name: 'Reveal Pipewrench\'s class' });
    expect(within(dialog).getByText('Reveal')).toBeInTheDocument();
    expect(within(dialog).getByLabelText('Board (optional)')).toHaveValue(await generalId(w));
    expect(within(dialog).getByRole('combobox', { name: 'Thread' })).toHaveValue('The tea thread');
    const unmask = vi.spyOn(w.fake, 'unmask');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Reveal Pipewrench as a Face' }));
    await waitFor(() => expect(unmask).toHaveBeenCalledWith(w.pipe, w.thread, ''));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(await screen.findByText(/Pipewrench revealed as Face in The tea thread\./u)).toBeInTheDocument();
  });

  test('on a thread, the HUD\'s class tag opens the Turn dialog on that thread: the picker starts on it, and focus lands on the HUD\'s mask picker, which stays, when the opener is gone', async () => {
    const w = RevealWorld();
    await onThread(w);
    /* The class tag is the Turn's opener: its name starts with the class it shows, and no separate Turn button stands in the HUD. */
    const opener = await screen.findByRole('button', { name: 'Face: Turn Pipewrench' });
    /* The tag is a Tag inside the button, and the button takes the lit state (the glass screens plan, Task 8). */
    expect(opener).toHaveClass('kb-hud-turn', 'kb-glass-lit-host');
    expect(opener).not.toHaveClass('kb-glass-skew-tag', 'kb-glass-lit');
    const inside = opener.querySelector('.kb-glass-tag');
    expect(inside).toHaveClass('kb-hud-class', 'kb-glass-skew-tag', 'kb-glass-lit');
    expect(inside).toHaveAttribute('data-kb-tone', 'class');
    /* The tag wears the class's own colors, by the class's key (the instance writes them), not a blank chip. */
    expect(inside!.getAttribute('style')).toContain('--kb-glass-class-face-fill');
    expect(opener).toHaveTextContent(/^Face$/u);
    expect(screen.queryByRole('button', { name: 'Turn Pipewrench' })).toBeNull();
    await userEvent.click(opener);
    const dialog = await screen.findByRole('dialog', { name: 'Turn Pipewrench' });
    expect(within(dialog).getByRole('combobox', { name: 'Thread' })).toHaveValue('The tea thread');
    const turn = vi.spyOn(w.fake, 'turn');
    await userEvent.click(within(dialog).getByRole('radio', { name: /^Heel/u }));
    await userEvent.click(within(dialog).getByRole('button', { name: 'Confirm Turn' }));
    await waitFor(() => expect(turn).toHaveBeenCalledWith(w.pipe, 'heel', 'announced', false, false, w.thread));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(await screen.findByText(/Pipewrench's Turn is announced in The tea thread\./u)).toBeInTheDocument();
    /* A Turn waiting, announced or not, is My characters' to show: the opener is gone from the HUD. */
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Face: Turn Pipewrench' })).toBeNull());
    /* The tag stays, as a plain tag. */
    const plain = screen.getByText('Face', { selector: '.kb-hud-class > .kb-glass-upright' }).closest('.kb-glass-tag')!;
    expect(plain).toHaveAttribute('data-kb-tone', 'class');
    expect(plain.getAttribute('style')).toContain('--kb-glass-class-face-fill');
    expect(plain.closest('button')).toBeNull();
    expect(plain).not.toHaveClass('kb-glass-lit');
    /* The opener unmounted with the Turn: focus is on the HUD's mask picker, a persistent control, not on the body and not on the status line (a live region that empties). */
    const picker = await screen.findByRole('combobox', { name: 'Swap mask' });
    await waitFor(() => expect(document.activeElement).toBe(picker));
    expect(document.activeElement).not.toHaveClass('kb-hud-flash');
    /* The done line empties after 8s; focus must still be on an element in the document. */
    await act(async () => { await new Promise((r) => setTimeout(r, 8_500)); });
    expect(screen.queryByText(/Pipewrench's Turn is announced/u)).toBeNull();
    expect(document.activeElement).toBe(picker);
    expect(document.body).toContainElement(picker);
  }, 20_000);

  test('off a thread, the Board and Thread start empty', async () => {
    const w = RevealWorld();
    await off(w);
    await userEvent.click(await lineButton());
    const dialog = await screen.findByRole('dialog', { name: 'Reveal Pipewrench\'s class' });
    expect(within(dialog).getByLabelText('Board (optional)')).toHaveValue('');
    expect(within(dialog).getByRole('combobox', { name: 'Thread' })).toHaveValue('');
    expect(within(dialog).getByRole('button', { name: 'Reveal Pipewrench as a Face' })).toBeDisabled();
  });

  test('once the class is public the line reads "Revealed", and no button by either name is in the HUD', async () => {
    const w = RevealWorld();
    expect((await w.fake.unmask(w.pipe, w.thread, '')).ok).toBe(true);
    await off(w);
    const h = await hud();
    await waitFor(() => expect(within(h).getByText('Revealed')).toBeInTheDocument());
    expect(within(h).queryByRole('button', { name: /Secret: no other player sees this/u })).toBeNull();
    expect(within(h).queryByRole('button', { name: /Revealed/u })).toBeNull();
    expect(within(h).queryByText('Secret')).toBeNull();
    expect(within(h).getByText('Revealed').closest('.kb-hud-secret')?.querySelector('path')?.getAttribute('d')).toContain('M3 5 V3.4 a2.5 2.5 0 0 1 5 0');
  });

  test('after a Turn the class is private again, and the button is back', async () => {
    const w = RevealWorld();
    expect((await w.fake.unmask(w.pipe, w.thread, '')).ok).toBe(true);
    await off(w);
    await waitFor(() => expect(within(screen.getByRole('region', { name: 'Game HUD' })).getByText('Revealed')).toBeInTheDocument());
    expect((await w.fake.turn(w.pipe, 'heel', 'silent', false, false)).ok).toBe(true);
    /* The Turn lands at the next settlement. */
    w.fake.clock.advance(86_400_000);
    w.fake.seed.settle({});
    await userEvent.click(screen.getByRole('button', { name: 'Refresh the player' }));
    expect(await lineButton()).toBeInTheDocument();
  });

  test('a reveal from the HUD leaves focus on the Revealed line, not on the page body', async () => {
    const w = RevealWorld();
    await onThread(w);
    await userEvent.click(await lineButton());
    const dialog = await screen.findByRole('dialog', { name: 'Reveal Pipewrench\'s class' });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Reveal Pipewrench as a Face' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    const h = await hud();
    const line = within(h).getByText('Revealed');
    expect(document.body).not.toHaveFocus();
    expect(line.closest('.kb-hud-secret')).toHaveFocus();
  });

  test('Esc in the overlay closes it, and focus returns to the button', async () => {
    const w = RevealWorld();
    await off(w);
    const button = await lineButton();
    await userEvent.click(button);
    await screen.findByRole('dialog', { name: 'Reveal Pipewrench\'s class' });
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(window.location.pathname).toBe('/');
    expect(button).toHaveFocus();
  });

  test('Menu on a thread carries it to My characters, and Back to the thread does not open the overlay', async () => {
    const w = RevealWorld();
    await onThread(w);
    await screen.findByRole('button', { name: 'Secret: no other player sees this. Reveal Pipewrench\'s class' });
    await userEvent.click(screen.getByRole('button', { name: 'Menu' }));
    await waitFor(() => expect(window.location.pathname).toBe('/characters'));
    expect((window.history.state as { state: unknown }).state).toEqual({ thread: { id: w.thread, title: 'The tea thread', board: await generalId(w) } });
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

describe('the title bar: the frame wears it', () => {
  const group = () => screen.getByRole('group', { name: 'Window' });

  test('is drawn first, with the document\'s title in it', () => {
    setup(true, undefined, <PageTitle page="General" />);
    const bar = document.querySelector('.kb-titlebar')!;
    expect(bar).toBe(drawn()[0]);
    expect(bar).toHaveTextContent('General - Divided World');
    expect(document.title).toBe('General - Divided World');
  });

  test('signed in, Close is drawn and does not open My characters: the Menu does', async () => {
    window.history.replaceState(null, '', '/b/general?page=2');
    setup();
    await hud();
    await userEvent.click(await within(group()).findByRole('button', { name: 'Close' }));
    expect(here()).toBe('/');
    expect(document.documentElement.getAttribute('data-kb-window')).toBe('closed');
  });

  test('signed out, Close is drawn too (and there is still no Menu), and it closes the window at the Index', async () => {
    window.history.replaceState(null, '', '/b/general');
    setup(false);
    await hud();
    expect(screen.queryByRole('button', { name: 'Menu' })).toBeNull();
    await userEvent.click(within(group()).getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(document.documentElement.getAttribute('data-kb-window')).toBe('closed'));
    expect(here()).toBe('/');
  });

  test('draws Minimize enabled: it takes the window to the taskbar and the status line says so', async () => {
    setup();
    const min = within(group()).getByRole('button', { name: 'Minimize' });
    expect(min).not.toHaveAttribute('aria-disabled');
    expect(document.querySelector('.kb-window-status')).toHaveTextContent('');
    await userEvent.click(min);
    expect(document.documentElement.getAttribute('data-kb-window')).toBe('minimized');
    expect(document.querySelector('.kb-window-status')).toHaveTextContent('Window minimized.');
    expect(document.querySelector('.kb-window-status')).toHaveAttribute('role', 'status');
    const item = await waitFor(() => { const i = document.querySelector<HTMLElement>('button.kb-taskbar-item'); expect(i).not.toBeNull(); return i!; });
    expect(item).toHaveAccessibleName(document.title || 'Divided World');
    await waitFor(() => expect(document.activeElement).toBe(item));
    await userEvent.click(item);
    expect(document.documentElement.hasAttribute('data-kb-window')).toBe(false);
    expect(document.querySelector('.kb-window-status')).toHaveTextContent('');
    await waitFor(() => expect(document.activeElement).toBe(within(group()).getByRole('button', { name: 'Minimize' })));
  });

  describe('the caption travels (Task 5)', () => {
    /* A browser that animates: each animation waits until the test finishes it. */
    let runs: { done: () => void; frames: Keyframe[] }[];
    /* Where each part stands: the title bar, the item, the icon's picture, and the window's own left and width (the probe). */
    let boxes: Record<string, [number, number, number, number]>;
    beforeEach(() => {
      runs = [];
      boxes = { 'kb-titlebar': [10, 0, 800, 18], 'kb-taskbar-item': [100, 700, 150, 30], 'kb-desktop-icon-img': [20, 50, 32, 32], 'kb-zoom-probe': [6, 0, 808, 0] };
      vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
        const key = Object.keys(boxes).find((k) => (k === 'kb-desktop-icon-img' ? this.matches('.kb-desktop-icon img') : this.classList.contains(k)));
        const [left, top, width, height] = key ? boxes[key]! : [0, 0, 0, 0];
        return { left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON: () => ({}) } as DOMRect;
      });
      document.documentElement.setAttribute('data-kb-motion', 'full');
      (Element.prototype as { animate?: unknown }).animate = function (frames: Keyframe[]) {
        let done!: () => void;
        const finished = new Promise<void>((r) => { done = r; });
        runs.push({ done, frames });
        return { finished, cancel: () => done() };
      };
    });
    afterEach(() => { delete (Element.prototype as { animate?: unknown }).animate; });
    const item = () => document.querySelector<HTMLElement>('button.kb-taskbar-item')!;
    const away = () => document.documentElement.getAttribute('data-kb-window');

    test('Minimize takes the window away at once and the item stays unseen until the zoom ends', async () => {
      setup();
      await userEvent.click(within(group()).getByRole('button', { name: 'Minimize' }));
      expect(away()).toBe('minimized');
      expect(runs).toHaveLength(1);
      expect(item().style.opacity).toBe('0');
      await act(async () => { runs[0]!.done(); });
      await waitFor(() => expect(item().style.opacity).toBe(''));
      await waitFor(() => expect(document.activeElement).toBe(item()));
    });

    test('the item brings the window back only when its zoom resolves, and a press during the zoom is ignored', async () => {
      setup();
      await userEvent.click(within(group()).getByRole('button', { name: 'Minimize' }));
      await act(async () => { runs[0]!.done(); });
      await waitFor(() => expect(item().style.opacity).toBe(''));
      await userEvent.click(item());
      expect(runs).toHaveLength(2);
      expect(away(), 'still away while it travels').toBe('minimized');
      await userEvent.click(item());
      expect(runs, 'the press during the zoom starts nothing').toHaveLength(2);
      await act(async () => { runs[1]!.done(); });
      await waitFor(() => expect(away()).toBeNull());
      await waitFor(() => expect(document.activeElement).toBe(within(group()).getByRole('button', { name: 'Minimize' })));
    });

    test('a press on the item while Minimize\'s own zoom still runs is not lost: the window comes back when that zoom ends and its own has run', async () => {
      setup();
      await userEvent.click(within(group()).getByRole('button', { name: 'Minimize' }));
      await userEvent.click(item());
      expect(runs, 'the restore waits for the minimize zoom').toHaveLength(1);
      await act(async () => { runs[0]!.done(); });
      await waitFor(() => expect(runs).toHaveLength(2));
      expect(away()).toBe('minimized');
      await act(async () => { runs[1]!.done(); });
      await waitFor(() => expect(away()).toBeNull());
    });

    test('a press that waits on Minimize\'s zoom and is overtaken by a move starts nothing: no zoom flies over the open window', async () => {
      window.history.replaceState(null, '', '/b/general');
      setup(true, undefined, <Link to="/b/other">elsewhere</Link>);
      await hud();
      await userEvent.click(screen.getByRole('link', { name: 'elsewhere' }));
      await waitFor(() => expect(here()).toBe('/b/other'));
      await userEvent.click(within(group()).getByRole('button', { name: 'Minimize' }));
      await userEvent.click(item());
      expect(runs, 'the press waits on the minimize zoom').toHaveLength(1);
      act(() => window.history.back());
      await waitFor(() => expect(away()).toBeNull());
      await act(async () => { await Promise.resolve(); });
      expect(runs, 'the waiting press starts no zoom once the window is back by the move').toHaveLength(1);
      expect(away()).toBeNull();
    });

    test('two presses on the item while Minimize\'s zoom runs bring one zoom back, not two', async () => {
      setup();
      await userEvent.click(within(group()).getByRole('button', { name: 'Minimize' }));
      await userEvent.click(item());
      await userEvent.click(item());
      await act(async () => { runs[0]!.done(); });
      await waitFor(() => expect(runs).toHaveLength(2));
      await act(async () => { await Promise.resolve(); });
      expect(runs, 'the second waiting press finds the zoom back running').toHaveLength(2);
      await act(async () => { runs[1]!.done(); });
      await waitFor(() => expect(away()).toBeNull());
    });

    test('a move that brings the window back during the zoom back ends that zoom: no caption flies over the open window', async () => {
      window.history.replaceState(null, '', '/b/general');
      setup(true, undefined, <Link to="/b/other">elsewhere</Link>);
      await hud();
      await userEvent.click(screen.getByRole('link', { name: 'elsewhere' }));
      await waitFor(() => expect(here()).toBe('/b/other'));
      await userEvent.click(within(group()).getByRole('button', { name: 'Minimize' }));
      await act(async () => { runs[0]!.done(); });
      await waitFor(() => expect(item().style.opacity).toBe(''));
      await userEvent.click(item());
      expect(runs).toHaveLength(2);
      expect(document.querySelector('.kb-zoom')!.hasAttribute('data-kb-zooming')).toBe(true);
      act(() => window.history.back());
      await waitFor(() => expect(away()).toBeNull());
      expect(document.querySelector('.kb-zoom')!.hasAttribute('data-kb-zooming'), 'the caption is gone the moment the window is back').toBe(false);
    });

    const px = (b: [number, number, number, number]): Keyframe => ({ left: `${b[0]}px`, top: `${b[1]}px`, width: `${b[2]}px`, height: `${b[3]}px` });

    test('the caption goes from the bar\'s box to the item\'s, and back from the item\'s box to the bar\'s, moved by a resize of the window', async () => {
      setup();
      await userEvent.click(within(group()).getByRole('button', { name: 'Minimize' }));
      expect(runs[0]!.frames).toEqual([px(boxes['kb-titlebar']!), px(boxes['kb-taskbar-item']!)]);
      await act(async () => { runs[0]!.done(); });
      await waitFor(() => expect(item().style.opacity).toBe(''));
      boxes['kb-zoom-probe'] = [0, 0, 908, 0];
      await userEvent.click(item());
      expect(runs[1]!.frames).toEqual([px(boxes['kb-taskbar-item']!), px([4, 0, 900, 18])]);
    });

    test('the icon\'s picture is where the zoom back starts', async () => {
      window.history.replaceState(null, '', '/');
      document.head.insertAdjacentHTML('beforeend', '<link rel="icon" href="/icon.png">');
      setup();
      await hud();
      await userEvent.click(within(group()).getByRole('button', { name: 'Close' }));
      fireEvent.doubleClick(document.querySelector('button.kb-desktop-icon')!);
      document.head.querySelectorAll('link[rel="icon"]').forEach((l) => l.remove());
      expect(runs[0]!.frames).toEqual([px(boxes['kb-desktop-icon-img']!), px(boxes['kb-titlebar']!)]);
    });

    test('a zoom whose animation never ends is ended by the timer: the item is shown and the window comes back', async () => {
      setup();
      await userEvent.click(within(group()).getByRole('button', { name: 'Minimize' }));
      expect(item().style.opacity).toBe('0');
      await waitFor(() => expect(item().style.opacity).toBe(''), { timeout: 2000 });
      await userEvent.click(item());
      await waitFor(() => expect(away()).toBeNull(), { timeout: 2000 });
    });

    test('a zoom back that a move outlived does not reopen the window over a later Minimize', async () => {
      window.history.replaceState(null, '', '/b/general');
      setup(true, undefined, <Link to="/b/other">elsewhere</Link>);
      await hud();
      await userEvent.click(screen.getByRole('link', { name: 'elsewhere' }));
      await waitFor(() => expect(here()).toBe('/b/other'));
      await userEvent.click(within(group()).getByRole('button', { name: 'Minimize' }));
      await act(async () => { runs[0]!.done(); });
      await waitFor(() => expect(item().style.opacity).toBe(''));
      await userEvent.click(item());
      expect(runs).toHaveLength(2);
      act(() => window.history.back());
      await waitFor(() => expect(away()).toBeNull());
      await userEvent.click(within(group()).getByRole('button', { name: 'Minimize' }));
      expect(away()).toBe('minimized');
      await act(async () => { runs[1]!.done(); });
      await waitFor(() => expect(runs.length).toBeGreaterThan(2));
      expect(away(), 'the old zoom\'s end did not open the window').toBe('minimized');
      expect(item().style.opacity, 'and did not show the item early').toBe('0');
      await act(async () => { runs[2]!.done(); });
      await waitFor(() => expect(item().style.opacity).toBe(''));
      expect(away()).toBe('minimized');
    });

    test('a move that opens the window while Minimize\'s zoom runs drops it: nothing stays hidden, running or reopens', async () => {
      window.history.replaceState(null, '', '/b/general');
      setup(true, undefined, <Link to="/b/other">elsewhere</Link>);
      await hud();
      await userEvent.click(screen.getByRole('link', { name: 'elsewhere' }));
      await waitFor(() => expect(here()).toBe('/b/other'));
      await userEvent.click(within(group()).getByRole('button', { name: 'Minimize' }));
      act(() => window.history.back());
      await waitFor(() => expect(away()).toBeNull());
      await userEvent.click(within(group()).getByRole('button', { name: 'Minimize' }));
      await act(async () => { runs[0]!.done(); });
      await act(async () => { runs[1]!.done(); });
      await waitFor(() => expect(item().style.opacity).toBe(''));
      await userEvent.click(item());
      expect(runs.length, 'the press starts the zoom back').toBe(3);
    });

    test('the icon brings the window back after its picture\'s zoom, and Close does not zoom', async () => {
      window.history.replaceState(null, '', '/');
      setup();
      await hud();
      await userEvent.click(within(group()).getByRole('button', { name: 'Close' }));
      expect(away()).toBe('closed');
      expect(runs).toHaveLength(0);
      const icon = document.querySelector<HTMLElement>('button.kb-desktop-icon')!;
      fireEvent.doubleClick(icon);
      expect(runs).toHaveLength(1);
      expect(away()).toBe('closed');
      fireEvent.doubleClick(icon);
      expect(runs).toHaveLength(1);
      await act(async () => { runs[0]!.done(); });
      await waitFor(() => expect(away()).toBeNull());
    });

    test('a resize while the window is open reads the bar again, so the icon\'s zoom after Close lands where the bar now is', async () => {
      window.history.replaceState(null, '', '/');
      setup();
      await hud();
      boxes['kb-titlebar'] = [40, 0, 700, 18];
      act(() => { window.dispatchEvent(new Event('resize')); });
      await userEvent.click(within(group()).getByRole('button', { name: 'Close' }));
      fireEvent.doubleClick(document.querySelector<HTMLElement>('button.kb-desktop-icon')!);
      expect(runs[0]!.frames[1]).toEqual(px([40, 0, 700, 18]));
    });

    test('a resize while the window is away does not read the bar, which is not laid out then', async () => {
      window.history.replaceState(null, '', '/');
      setup();
      await hud();
      await userEvent.click(within(group()).getByRole('button', { name: 'Close' }));
      /* Not laid out, the bar measures nothing. */
      boxes['kb-titlebar'] = [0, 0, 0, 0];
      act(() => { window.dispatchEvent(new Event('resize')); });
      fireEvent.doubleClick(document.querySelector<HTMLElement>('button.kb-desktop-icon')!);
      expect(runs[0]!.frames[1], 'the bar\'s place is the box read while open').toEqual(px([10, 0, 800, 18]));
    });

    test('reduced motion: nothing travels and the states change at once', async () => {
      document.documentElement.setAttribute('data-kb-motion', 'reduce');
      setup();
      await userEvent.click(within(group()).getByRole('button', { name: 'Minimize' }));
      expect(item().style.opacity).toBe('');
      await userEvent.click(item());
      expect(away()).toBeNull();
      expect(runs).toHaveLength(0);
    });
  });

  test('Close on the Index closes at once, and the icon (focused, selected) brings the window back to the Index', async () => {
    window.history.replaceState(null, '', '/');
    setup();
    await hud();
    await userEvent.click(within(group()).getByRole('button', { name: 'Close' }));
    expect(document.documentElement.getAttribute('data-kb-window')).toBe('closed');
    expect(document.querySelector('.kb-window-status')).toHaveTextContent('Window closed.');
    expect(document.querySelector('.kb-taskbar-item')).toBeNull();
    const icon = document.querySelector<HTMLElement>('button.kb-desktop-icon')!;
    await waitFor(() => expect(document.activeElement).toBe(icon));
    expect(icon).toHaveAttribute('data-kb-selected');
    fireEvent.doubleClick(icon);
    expect(document.documentElement.hasAttribute('data-kb-window')).toBe(false);
    expect(here()).toBe('/');
  });

  test('the root\'s attribute is removed when the frame unmounts while the window is away', async () => {
    const { unmount } = setup();
    await userEvent.click(within(group()).getByRole('button', { name: 'Minimize' }));
    expect(document.documentElement.getAttribute('data-kb-window')).toBe('minimized');
    unmount();
    expect(document.documentElement.hasAttribute('data-kb-window')).toBe(false);
  });

  describe('Close goes through the router\'s guard', () => {
    let proceed: (() => void) | null = null;
    function Hold() {
      useNavigationGuard((p) => { proceed = p; return true; });
      return <p>holding</p>;
    }
    /* Mounted a render late, so its guard registers after the frame's own play guard (the router keeps one), as a screen's does once it has opened. */
    function Holding() {
      const [on, setOn] = useState(false);
      useEffect(() => setOn(true), []);
      return on ? <Hold /> : null;
    }
    beforeEach(() => { proceed = null; });

    test('a move the guard holds closes nothing until it proceeds', async () => {
      window.history.replaceState(null, '', '/b/general');
      setup(true, undefined, <Holding />);
      await hud();
      await userEvent.click(within(group()).getByRole('button', { name: 'Close' }));
      expect(proceed).not.toBeNull();
      expect(document.documentElement.hasAttribute('data-kb-window')).toBe(false);
      expect(here()).toBe('/b/general');
      act(() => proceed!());
      await waitFor(() => expect(document.documentElement.getAttribute('data-kb-window')).toBe('closed'));
      expect(here()).toBe('/');
    });

    test('a guard that never proceeds leaves the window open and the address unchanged', async () => {
      window.history.replaceState(null, '', '/b/general');
      setup(true, undefined, <Holding />);
      await hud();
      await userEvent.click(within(group()).getByRole('button', { name: 'Close' }));
      await new Promise((r) => setTimeout(r, 50));
      expect(document.documentElement.hasAttribute('data-kb-window')).toBe(false);
      expect(here()).toBe('/b/general');
    });
  });

  test('a popped return to the entry Close made opens the window and does not close it', async () => {
    window.history.replaceState(null, '', '/b/general');
    setup(true, undefined, <Link to="/b/other">elsewhere</Link>);
    await hud();
    await userEvent.click(within(group()).getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(document.documentElement.getAttribute('data-kb-window')).toBe('closed'));
    expect((window.history.state as { state: unknown }).state).toEqual({ closes: true });
    fireEvent.doubleClick(document.querySelector('button.kb-desktop-icon')!);
    await userEvent.click(screen.getByRole('link', { name: 'elsewhere' }));
    await waitFor(() => expect(here()).toBe('/b/other'));
    act(() => window.history.back());
    await waitFor(() => expect(here()).toBe('/'));
    expect(document.documentElement.hasAttribute('data-kb-window')).toBe(false);
    await new Promise((r) => setTimeout(r, 30));
    expect(document.documentElement.hasAttribute('data-kb-window')).toBe(false);
  });

  test('a move that lands while the window is away opens it', async () => {
    window.history.replaceState(null, '', '/b/general');
    setup(true, undefined, <Link to="/b/other">elsewhere</Link>);
    await userEvent.click(within(group()).getByRole('button', { name: 'Minimize' }));
    expect(document.documentElement.getAttribute('data-kb-window')).toBe('minimized');
    fireEvent.click(screen.getByRole('link', { name: 'elsewhere', hidden: true }));
    await waitFor(() => expect(here()).toBe('/b/other'));
    expect(document.documentElement.hasAttribute('data-kb-window')).toBe(false);
  });

  test('a frame held for the glass\'s exit and then present again shows the window open (the other way back from the glass)', async () => {
    /* The board is held under the glass until the glass has opened (web/src/App.tsx); a Back in that time brings back the same element, not a fresh frame. */
    let show: (on: boolean) => void = () => {};
    const Harness = ({ frame }: { readonly frame: ReactNode }) => {
      const [on, setOn] = useState(true);
      show = setOn;
      return <AnimatePresence initial={false}>{on && <Leaving key="board" holdUntil={() => () => {}}>{frame}</Leaving>}</AnimatePresence>;
    };
    setup(true, undefined, <p>page</p>, 'invite', 240, (id) => pub(id, id), 600, null, (frame) => <Harness frame={frame} />);
    await hud();
    await userEvent.click(within(group()).getByRole('button', { name: 'Minimize' }));
    expect(document.documentElement.getAttribute('data-kb-window')).toBe('minimized');
    act(() => show(false));
    expect(document.querySelector('.kb-frame')).not.toBeNull();
    act(() => show(true));
    expect(document.documentElement.hasAttribute('data-kb-window')).toBe(false);
  });

  describe('the window\'s return and the scroll and focus it owes (the Task 3 quality review)', () => {
    /* The document's scroll, as the page would have it, and every scrollTo with whether the window was still away when it was called. */
    let y = 0;
    let calls: { y: number; away: boolean }[] = [];
    beforeEach(() => {
      y = 0;
      calls = [];
      Object.defineProperty(window, 'scrollY', { configurable: true, get: () => y });
      vi.spyOn(window, 'scrollTo').mockImplementation(((_x: number, to: number) => { calls.push({ y: to, away: document.documentElement.hasAttribute('data-kb-window') }); y = to; }) as typeof window.scrollTo);
    });
    afterEach(() => { delete (window as { scrollY?: number }).scrollY; });
    const min = () => within(group()).getByRole('button', { name: 'Minimize' });
    const closeBtn = () => within(group()).getByRole('button', { name: 'Close' });
    const taskbar = () => document.querySelector<HTMLElement>('button.kb-taskbar-item')!;

    /** The board at y 300, a move to /b/other, and the window then minimized or closed there. */
    async function awayAtOther(how: 'minimize' | 'close') {
      window.history.replaceState(null, '', '/b/general');
      setup(true, undefined, <Link to="/b/other">elsewhere</Link>);
      await hud();
      y = 300;
      await userEvent.click(screen.getByRole('link', { name: 'elsewhere' }));
      await waitFor(() => expect(here()).toBe('/b/other'));
      calls = [];
      y = 40;
      if (how === 'minimize') await userEvent.click(min());
      else { await userEvent.click(closeBtn()); await waitFor(() => expect(document.documentElement.getAttribute('data-kb-window')).toBe('closed')); }
    }

    test('a Back that lands while minimized finds the window open when the router restores the board\'s scroll', async () => {
      await awayAtOther('minimize');
      expect(document.documentElement.getAttribute('data-kb-window')).toBe('minimized');
      act(() => window.history.back());
      await waitFor(() => expect(here()).toBe('/b/general'));
      const restore = calls.find((c) => c.y === 300);
      expect(restore).toBeDefined();
      expect(restore!.away).toBe(false);
      expect(document.documentElement.hasAttribute('data-kb-window')).toBe(false);
    });

    test('a Back that lands while closed finds the window open when the router restores the scroll', async () => {
      await awayAtOther('close');
      /* Close left /b/other (kept at its scroll of 40) for the Index; Back returns to it. */
      act(() => window.history.back());
      await waitFor(() => expect(here()).toBe('/b/other'));
      const restore = calls.find((c) => c.y === 40);
      expect(restore).toBeDefined();
      expect(restore!.away).toBe(false);
    });

    test('a move that lands while away leaves focus on the page, as after any move', async () => {
      await awayAtOther('minimize');
      act(() => window.history.back());
      await waitFor(() => expect(here()).toBe('/b/general'));
      await waitFor(() => expect(document.activeElement).toBe(document.querySelector('main.kb-page')));
    });

    test('the away rule keeps the toasts\' live region and the toasts in the page, and names no catch-all class', async () => {
      setup();
      await hud();
      const frame = document.querySelector('.kb-frame')!;
      expect(frame.querySelector(':scope > .kb-toasts-live')).not.toBeNull();
      const css = readFileSync(join(process.cwd(), 'engine/ui/frame/frame.css'), 'utf8');
      const rule = /:root\[data-kb-window\] \.kb-frame > :not\(([^)]*)\)/u.exec(css)![1]!;
      expect(rule).toContain('.kb-toasts-live');
      expect(rule).toContain('.kb-toasts');
      expect(rule).not.toContain('.kb-visually-hidden');
    });

    test('the tips are held while the window is away, so no spotlight starts over a page that is not laid out, and let go when it is back', async () => {
      let tips: TipsStore | null = null;
      function Probe() { tips = useTipsStore(); return <p>page</p>; }
      setup(true, undefined, <Probe />);
      await screen.findByRole('region', { name: 'Game HUD' });
      expect(tips!.holding()).toBe(false);
      await userEvent.click(within(group()).getByRole('button', { name: 'Minimize' }));
      expect(tips!.holding()).toBe(true);
      await userEvent.click(await waitFor(() => { const i = document.querySelector<HTMLElement>('button.kb-taskbar-item'); expect(i).not.toBeNull(); return i!; }));
      expect(tips!.holding()).toBe(false);
      await userEvent.click(within(group()).getByRole('button', { name: 'Close' }));
      expect(tips!.holding()).toBe(true);
    });

    test('the layers that follow a post are not drawn while the window is away (base.css, whoops.css)', () => {
      const rules = (f: string) => readFileSync(join(process.cwd(), f), 'utf8').replace(/\/\*[\s\S]*?\*\//gu, '');
      const base = rules('engine/ui/base.css');
      expect(base).toMatch(/:root\[data-kb-window\] canvas\.kb-shine-cling[^{}]*\{[^}]*display:\s*none/u);
      expect(base).toMatch(/:root\[data-kb-window\] canvas\[data-kb-landing\][^{}]*\{[^}]*display:\s*none/u);
      expect(base).toMatch(/:root\[data-kb-window\] \.kb-float[^{}]*\{[^}]*display:\s*none/u);
      expect(base).toMatch(/:root\[data-kb-window\] \.kb-tooltip-wrap[^{}]*\{[^}]*display:\s*none/u);
      /* The quote offer is placed once against the selection it read, which is in the hidden page. */
      expect(base).toMatch(/:root\[data-kb-window\] \.kb-selection-quote[^{}]*\{[^}]*display:\s*none/u);
      const whoops = rules('instances/divided-world/cards/whoops/whoops.css');
      expect(whoops).toMatch(/:root\[data-kb-window\] \.kb-whoops-cursor[^{}]*\{[^}]*display:\s*none/u);
      /* Confetti and drips read their post once and fly free: left alone. */
      expect(whoops).not.toMatch(/data-kb-window\][^{}]*kb-whoops-drips/u);
    });

    test('Minimize then the item puts the kept scroll back before paint, and focus on Minimize without scrolling', async () => {
      window.history.replaceState(null, '', '/b/general');
      setup();
      await hud();
      y = 420;
      const focus = vi.spyOn(HTMLElement.prototype, 'focus');
      await userEvent.click(min());
      y = 0;
      calls = [];
      await userEvent.click(taskbar());
      expect(calls).toEqual([{ y: 420, away: false }]);
      await waitFor(() => expect(document.activeElement).toBe(min()));
      expect(focus.mock.calls.some(([o], i) => (focus.mock.contexts[i] as HTMLElement) === min() && (o as FocusOptions | undefined)?.preventScroll === true)).toBe(true);
    });

    test('Minimize, then a move to another page, and the kept scroll is not put back', async () => {
      window.history.replaceState(null, '', '/b/general');
      setup(true, undefined, <Link to="/b/other">elsewhere</Link>);
      await hud();
      y = 500;
      await userEvent.click(min());
      calls = [];
      fireEvent.click(screen.getByRole('link', { name: 'elsewhere', hidden: true }));
      await waitFor(() => expect(here()).toBe('/b/other'));
      expect(calls.some((c) => c.y === 500)).toBe(false);
    });

    test('no scroll is restored after Close, and focus returns to Close after the icon without scrolling', async () => {
      window.history.replaceState(null, '', '/');
      setup();
      await hud();
      y = 250;
      const focus = vi.spyOn(HTMLElement.prototype, 'focus');
      await userEvent.click(closeBtn());
      calls = [];
      fireEvent.doubleClick(document.querySelector('button.kb-desktop-icon')!);
      expect(calls.some((c) => c.y === 250)).toBe(false);
      await waitFor(() => expect(document.activeElement).toBe(closeBtn()));
      expect(focus.mock.calls.some(([o], i) => (focus.mock.contexts[i] as HTMLElement) === closeBtn() && (o as FocusOptions | undefined)?.preventScroll === true)).toBe(true);
    });
  });

  test('the toolbar has no Full Screen button, wherever full screen is supported', () => {
    Object.defineProperty(document, 'fullscreenEnabled', { value: true, configurable: true });
    setup();
    expect(within(screen.getByRole('toolbar', { name: 'Browser' })).queryByRole('button', { name: /Full Screen/u })).toBeNull();
    Object.defineProperty(document, 'fullscreenEnabled', { value: false, configurable: true });
  });

  describe('Maximize', () => {
    let element: Element | null = null;
    const request = vi.fn(async () => {});
    const exit = vi.fn(async () => {});
    const change = (to: Element | null) => act(() => { element = to; document.dispatchEvent(new Event('fullscreenchange')); });
    beforeEach(() => {
      element = null;
      request.mockClear(); exit.mockClear();
      Object.defineProperty(document, 'fullscreenEnabled', { value: true, configurable: true });
      Object.defineProperty(document, 'fullscreenElement', { get: () => element, configurable: true });
      Object.defineProperty(document.documentElement, 'requestFullscreen', { value: request, configurable: true });
      Object.defineProperty(document, 'exitFullscreen', { value: exit, configurable: true });
    });
    afterEach(() => { Object.defineProperty(document, 'fullscreenEnabled', { value: false, configurable: true }); });

    test('is drawn, disabled and doing nothing, where full screen is unsupported', () => {
      Object.defineProperty(document, 'fullscreenEnabled', { value: false, configurable: true });
      setup();
      const max = within(group()).getByRole('button', { name: 'Maximize' });
      expect(max).toHaveAttribute('aria-disabled', 'true');
      fireEvent.click(max);
      expect(request).not.toHaveBeenCalled();
    });

    test('sits between Minimize and Close, requests full screen, and becomes Restore, which exits', async () => {
      setup();
      await hud();
      await within(group()).findByRole('button', { name: 'Close' });
      const names = Array.from(group().querySelectorAll('button')).map((b) => b.getAttribute('aria-label'));
      expect(names).toEqual(['Minimize', 'Maximize', 'Close']);
      fireEvent.click(within(group()).getByRole('button', { name: 'Maximize' }));
      await act(async () => { await Promise.resolve(); });
      expect(request).toHaveBeenCalledTimes(1);
      change(document.documentElement);
      fireEvent.click(within(group()).getByRole('button', { name: 'Restore' }));
      await act(async () => { await Promise.resolve(); });
      expect(exit).toHaveBeenCalledTimes(1);
      change(null);
      expect(within(group()).getByRole('button', { name: 'Maximize' })).toBeInTheDocument();
    });
  });

  test('is drawn in the inactive gray while the window has no focus', () => {
    vi.spyOn(document, 'hasFocus').mockReturnValue(true);
    setup();
    const bar = document.querySelector('.kb-titlebar')!;
    expect(bar).toHaveAttribute('data-kb-active', 'true');
    act(() => { vi.spyOn(document, 'hasFocus').mockReturnValue(false); window.dispatchEvent(new Event('blur')); });
    expect(bar).toHaveAttribute('data-kb-active', 'false');
  });
});
