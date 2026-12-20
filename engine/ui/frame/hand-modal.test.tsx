/**
 * The hand on the Main board is a modal (the hand-arc design, sections 2 to 4): while it is open the rest of the HUD is
 * inert and faded, a press outside the cards closes it and acts on nothing beneath, opening puts the keyboard on a card,
 * arming a card closes it and leaves the card's peek over the hand button. The Phone board's sheet is the same modal, with no peek (a post's + mark and the
 * hand button's words say what is armed there), and the Phone board's tests below hold it to it.
 * The Frame here is the real one over a fake API, as Frame.test.tsx draws it.
 */
import { readFileSync } from 'node:fs';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { KayfaApi, MyCharacter } from '../data/api.ts';
import { KayfaProvider, type Kayfa } from '../context.tsx';
import { PlayerProvider } from '../player.tsx';
import { RouterProvider } from '../router.tsx';
import { testGlass } from '../test-world.tsx';
import { forgetBoard } from '../glass/back.ts';
import { Frame } from './Frame.tsx';
import { usePlay } from '../cards/play.tsx';
import { ENGINE_DEFAULT_PRONOUNS } from '../../rules/pronouns.ts';
import { light } from '../glass/light.ts';
import { CHROME_LAYER, isLayerHeld, PAGE_LAYER } from '../glass/smoke-hold.ts';

/* jsdom has no WAAPI: Motion's `animate`, which glass/play.ts runs the cards' deal and gather with, is a stub that holds each run until a test settles it. */
interface Run { readonly el: HTMLElement; readonly frames: Record<string, unknown[]>; readonly transition: { readonly duration?: number; readonly delay?: number } | undefined; settle: () => void; readonly stop: ReturnType<typeof vi.fn> }
const runs: Run[] = [];
/* What was held of the haze, as each hold was asked for: smoke-hold.ts itself runs as it is, and the kind of a hold is what its readers (isLayerHeld, isFullyHeld) tell a modal's from a full one's by. */
const holdsAsked = vi.hoisted(() => [] as unknown[]);
vi.mock('../glass/smoke-hold.ts', async (importOriginal) => {
  const real = await importOriginal<typeof import('../glass/smoke-hold.ts')>();
  return { ...real, holdSmoke: (hold?: unknown) => { holdsAsked.push(hold); return real.holdSmoke(hold as never); } };
});
vi.mock('motion/react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('motion/react')>()),
  animate: (el: HTMLElement, frames: Record<string, unknown[]>, transition?: Run['transition']) => {
    let settle: () => void = () => {};
    const p = new Promise<void>((r) => { settle = r; });
    /* Motion's stop() commits the pose the run had reached; a mid-gather card is part way to the hand button and part way faded, and a sheet is part way blurred or cut. */
    const run = { el, frames, transition, settle, stop: vi.fn(() => { el.style.opacity = '0.4'; el.style.transform = 'translateX(30px) translateY(-20px) scale(0.8)'; el.style.filter = 'blur(6px)'; el.style.clipPath = 'inset(0 0 40% 0)'; }) };
    runs.push(run);
    return Object.assign(p, { stop: run.stop });
  },
}));

const mine = (id: string, name: string): MyCharacter => ({
  id, name, pronouns: ENGINE_DEFAULT_PRONOUNS, class: 'heel', classSince: '2026-10-01T00:00:00Z', classShownAt: null, classDueAt: null, turnOpensAt: null, debutedAt: '2026-10-01T00:00:00Z',
  retiredAt: null, pendingTurn: null, presenceHidden: false,
});

let heldCards: readonly { card: string; held: number }[] = [{ card: 'whoops', held: 2 }, { card: 'stick-around', held: 1 }];
afterEach(() => { heldCards = [{ card: 'whoops', held: 2 }, { card: 'stick-around', held: 1 }]; });

function setup(page = <p>page</p>) {
  const api = {
    now: () => Date.now(),
    jobStatus: async () => [],
    session: async () => ({ signedIn: true, account: 'acc' }),
    onSession: () => () => {},
    myCharacters: async () => [mine('a', 'Pipewrench')],
    wallet: async () => ({ balance: 240, cap: 600 }),
    myCards: async () => heldCards,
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
    ui: { glass: testGlass, licensing: { source: 'https://example.com/source', terms: 'T', credits: [] }, copy: { siteName: 'Divided World', siteTagline: 'dw.gripe', shopName: 'The Vending Machine', badges: [] }, cards: [], frontDoor: { prompt: { title: 'Who will you play as?', line: 'A test game.' } } },
    settings: { walletCap: 600, registrationMode: 'invite' },
  } as unknown as Kayfa;
  render(
    <RouterProvider>
      <KayfaProvider value={kayfa}>
        <PlayerProvider api={api}><Frame>{page}</Frame></PlayerProvider>
      </KayfaProvider>
    </RouterProvider>,
  );
}

/* Under Off the drawer is shown and hidden at once, so each test sees the page the moment the hand closes. */
beforeEach(() => { document.documentElement.setAttribute('data-kb-motion', 'reduce'); localStorage.clear(); sessionStorage.clear(); forgetBoard(); window.history.replaceState(null, '', '/'); });
afterEach(() => { runs.length = 0; cleanup(); document.documentElement.removeAttribute('data-kb-motion'); document.documentElement.removeAttribute('data-kb-text-size'); vi.restoreAllMocks(); });

/** The Phone board's layout, as a player's text size of 150% makes it (useBoard.ts). */
const phone = () => document.documentElement.setAttribute('data-kb-text-size', '150');
const handButton = () => screen.findByRole('button', { name: /^Hand, 3 postcards/u });
const card = (name: RegExp) => within(screen.getByRole('dialog', { name: 'Your hand' })).getByRole('button', { name });
/* An armed card's name ends ", armed: pick a post". */
const STICK = /^Stick Around, Sweet, Cast, common postcard/u;

describe('the hand\'s drawer and the light on the Main layout', () => {
  test('is never a receiver there: its face and edge are not drawn, so nothing is written into it', async () => {
    const register = vi.spyOn(light, 'register');
    setup();
    await userEvent.click(await handButton());
    expect(register.mock.calls.some(([el]) => el === document.querySelector('.kb-hand-drawer'))).toBe(false);
    expect(register.mock.calls.some(([el]) => (el as Element | null)?.matches?.('.kb-hand-foot, .kb-hand-head-chip')), 'nor are the sheet\'s foot and heading chip, which the Main board does not draw').toBe(false);
    register.mockRestore();
  });
});

describe('the phone sheet\'s heading chip and foot and the light', () => {
  test('the chip is a receiver only while the hand is open; the foot, whose face lies under its smoke, never is', async () => {
    phone();
    const register = vi.spyOn(light, 'register');
    setup();
    const hand = await handButton();
    const parts = () => register.mock.calls.map(([el]) => el as Element).filter((el) => el.matches('.kb-hand-foot, .kb-hand-head-chip'));
    expect(parts()).toEqual([]);
    await userEvent.click(hand);
    expect(parts().some((el) => el.matches('.kb-hand-foot')), 'the foot').toBe(false);
    expect(parts().some((el) => el.matches('.kb-hand-head-chip')), 'the heading chip').toBe(true);
    register.mockRestore();
  });
});

describe('an empty hand and the light', () => {
  const inDrawer = (register: { mock: { calls: unknown[][] } }) => register.mock.calls.map(([el]) => el as Element).filter((el) => el.closest('.kb-hand-drawer'));
  test.each(['Main', 'phone'])('on the %s layout its empty line is a receiver only while the hand is open', async (layout) => {
    heldCards = [];
    if (layout === 'phone') phone();
    const register = vi.spyOn(light, 'register');
    setup();
    const hand = await screen.findByRole('button', { name: /^Hand, 0 postcards/u });
    expect(document.querySelector('.kb-hand-empty')).not.toBeNull();
    expect(inDrawer(register)).toEqual([]);
    await userEvent.click(hand);
    expect(inDrawer(register).some((el) => el.matches('.kb-hand-empty'))).toBe(true);
    register.mockRestore();
  });
});

describe('the phone sheet and the light as it closes', () => {
  test('the sheet\'s heading slab is a receiver while the hand is open and through the sheet\'s exit, and is taken off when the exit ends; the drawer, which draws nothing, never is', async () => {
    phone();
    document.documentElement.setAttribute('data-kb-motion', 'full');
    const off = vi.fn();
    const register = vi.spyOn(light, 'register').mockImplementation(() => off);
    setup();
    const hand = await handButton();
    const drawer = () => document.querySelector('.kb-hand-drawer')!;
    const mine = () => register.mock.calls.filter(([el]) => el === drawer().querySelector('.kb-hand-head-chip')).length;
    expect(mine()).toBe(0);
    await userEvent.click(hand);
    expect(mine()).toBe(1);
    expect(register.mock.calls.some(([el]) => el === drawer()), 'the drawer itself').toBe(false);
    const unregistered = () => off.mock.calls.length;
    const before = unregistered();
    runs.length = 0;
    await userEvent.click(hand);
    expect(drawer()).toHaveAttribute('data-kb-exiting', '');
    /* The exit is playing: the sheet is still a receiver (its registration has not been taken off). */
    expect(unregistered()).toBe(before);
    await act(async () => { for (const r of runs) r.settle(); });
    await waitFor(() => expect((drawer() as HTMLElement).hidden).toBe(true));
    expect(unregistered()).toBeGreaterThan(before);
    register.mockRestore();
  });

  /*
   * #1885: the close ended with one frame of the open sheet. The exit's end (glass/play.ts) runs on an animation frame: it took the exit's final values off the
   * drawer there, and the hide was a state update React committed in a later task, after that frame was drawn. So the drawer is read at the end of every
   * animation frame callback, the last moment before a frame can be drawn: once the close has begun it is hidden, or it still wears the exit (here its
   * opacity, which Motion writes inline as a run finishes), and never the shown sheet at rest.
   */
  test('the close never draws a frame of the open sheet: the exit\'s values come off the drawer only in the frame that hides it', async () => {
    document.documentElement.setAttribute('data-kb-motion', 'full');
    phone();
    setup();
    const hand = await handButton();
    const drawer = document.querySelector<HTMLElement>('.kb-hand-drawer')!;
    await userEvent.click(hand);
    await act(async () => { for (const r of runs) r.settle(); });
    await act(async () => { await new Promise((r) => requestAnimationFrame(() => r(null))); });
    runs.length = 0;
    const drawn: { hidden: boolean; opacity: string }[] = [];
    const raf = window.requestAnimationFrame.bind(window);
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => raf((t) => { cb(t); drawn.push({ hidden: drawer.hidden, opacity: drawer.style.opacity }); }));
    await userEvent.click(hand);
    expect(drawer).toHaveAttribute('data-kb-exiting', '');
    expect(runs.some((r) => r.el === drawer)).toBe(true);
    /* Motion writes each run's final values inline as it finishes: the sheet's exit and each card's gather end at opacity 0. */
    for (const r of runs) r.el.style.opacity = '0';
    /* The sheet's exit ends a frame before the last card's gather: the drawer stays as the exit left it until the last one is in. */
    const frame = () => act(async () => { await new Promise((r) => raf(() => r(null))); });
    await act(async () => { for (const r of runs) if (r.el === drawer) r.settle(); });
    await frame();
    await frame();
    expect(drawer.hidden).toBe(false);
    await act(async () => { for (const r of runs) if (r.el !== drawer) r.settle(); });
    await waitFor(() => expect(drawer.hidden).toBe(true));
    await act(async () => { await new Promise((r) => setTimeout(r, 50)); });
    expect(drawn.length).toBeGreaterThan(0);
    expect(drawn.filter((d) => !d.hidden && d.opacity === '')).toEqual([]);
    /* And the hidden drawer keeps nothing of the exit: a filter left on it would make it the containing block of the glass's fixed smoke. */
    for (const p of ['opacity', 'transform', 'filter', 'clip-path', 'mask-image']) expect(drawer.style.getPropertyValue(p), p).toBe('');
  });
});

describe('the hand on the Main board is a modal', () => {
  test('it is a dialog named Your hand, the plate, the aura, Menu and Alerts are inert, and the first card has focus', async () => {
    setup();
    await userEvent.click(await handButton());
    const dialog = screen.getByRole('dialog', { name: 'Your hand' });
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    const hud = document.querySelector('.kb-hud')!;
    expect(hud).toHaveAttribute('data-kb-hand-open');
    for (const sel of ['.kb-hud-plate', '.kb-hud-aura', '.kb-hud-menu', '.kb-hud-alerts']) expect(hud.querySelector(sel), sel).toHaveAttribute('inert');
    expect(hud.querySelector('.kb-hud-hand')).not.toHaveAttribute('inert');
    expect(document.activeElement).toBe(dialog.querySelector('li.kb-hand-card > button'));
  });

  test('a press on the backdrop closes the hand and returns focus to the hand button, and the click that follows reaches nothing beneath', async () => {
    const under = vi.fn();
    setup(<button type="button" onClick={under}>beneath</button>);
    const hand = await handButton();
    await userEvent.click(hand);
    const backdrop = document.querySelector('.kb-hand-backdrop')!;
    expect(backdrop).toHaveAttribute('aria-hidden', 'true');
    fireEvent.pointerDown(backdrop, { button: 0 });
    expect(hand).toHaveAttribute('aria-expanded', 'false');
    expect(hand).toHaveFocus();
    expect(document.querySelector('.kb-hand-backdrop')).toBeNull();
    /* The backdrop is gone, so the browser's click lands on what lay beneath it. */
    fireEvent.click(screen.getByRole('button', { name: 'beneath' }));
    expect(under).not.toHaveBeenCalled();
    /* Only that one click: the next acts as usual. */
    fireEvent.click(screen.getByRole('button', { name: 'beneath' }));
    expect(under).toHaveBeenCalledTimes(1);
  });

  test('a right or middle press on the backdrop does nothing: the hand stays open', async () => {
    setup();
    const hand = await handButton();
    await userEvent.click(hand);
    for (const button of [1, 2]) fireEvent.pointerDown(document.querySelector('.kb-hand-backdrop')!, { button });
    expect(hand).toHaveAttribute('aria-expanded', 'true');
    expect(document.querySelector('.kb-hand-backdrop')).not.toBeNull();
  });

  test('a press that ends without a click (a touch that becomes a scroll, a context menu, a drag) leaves no swallower for the next real click', async () => {
    const under = vi.fn();
    setup(<button type="button" onClick={under}>beneath</button>);
    const hand = await handButton();
    for (const ends of ['pointercancel', 'contextmenu'] as const) {
      await userEvent.click(hand);
      fireEvent.pointerDown(document.querySelector('.kb-hand-backdrop')!, { button: 0, pointerId: 7 });
      expect(hand).toHaveAttribute('aria-expanded', 'false');
      fireEvent(window, new Event(ends === 'contextmenu' ? 'contextmenu' : 'pointercancel', { bubbles: true }));
      fireEvent.click(screen.getByRole('button', { name: 'beneath' }));
      expect(under, ends).toHaveBeenCalledTimes(ends === 'pointercancel' ? 1 : 2);
    }
  });

  test('a later press drops the swallower of an earlier one', async () => {
    const under = vi.fn();
    setup(<button type="button" onClick={under}>beneath</button>);
    const hand = await handButton();
    await userEvent.click(hand);
    fireEvent.pointerDown(document.querySelector('.kb-hand-backdrop')!, { button: 0 });
    fireEvent.pointerDown(screen.getByRole('button', { name: 'beneath' }), { button: 0 });
    fireEvent.click(screen.getByRole('button', { name: 'beneath' }));
    expect(under).toHaveBeenCalledTimes(1);
  });

  test('a press on the HUD itself (its plate, or its bare ground) closes the hand like the backdrop, but a press on the hand button is the button\'s', async () => {
    const under = vi.fn();
    setup(<button type="button" onClick={under}>beneath</button>);
    const hand = await handButton();
    await userEvent.click(hand);
    const plate = document.querySelector('.kb-hud-plate')!;
    fireEvent.pointerDown(plate, { button: 0 });
    expect(hand).toHaveAttribute('aria-expanded', 'false');
    expect(hand).toHaveFocus();
    fireEvent.click(plate);
    expect(under).not.toHaveBeenCalled();
    await userEvent.click(hand);
    expect(hand).toHaveAttribute('aria-expanded', 'true');
    fireEvent.pointerDown(document.querySelector('.kb-hud')!, { button: 0 });
    expect(hand).toHaveAttribute('aria-expanded', 'false');
    /* The press's own click is swallowed once, then the hand button's press is not a dismissal: its click opens the hand. */
    fireEvent.click(screen.getByRole('button', { name: 'beneath' }));
    await userEvent.click(hand);
    expect(hand).toHaveAttribute('aria-expanded', 'true');
    fireEvent.pointerDown(hand);
    expect(hand).toHaveAttribute('aria-expanded', 'true');
  });

  test('pressing a card arms it and closes the hand, and the armed card shows as a peek over the hand button', async () => {
    setup();
    const hand = await handButton();
    expect(document.querySelector('.kb-hand-peek')).toBeNull();
    await userEvent.click(hand);
    expect(document.querySelector('.kb-hand-peek')).toBeNull();
    await userEvent.click(card(STICK));
    expect(hand).toHaveAttribute('aria-expanded', 'false');
    expect(hand).toHaveFocus();
    const peek = document.querySelector('.kb-hand-peek')!;
    expect(peek).not.toHaveAttribute('aria-hidden');
    const press = within(peek as HTMLElement).getByRole('button', { name: 'Armed · Stick Around, press to put it back' });
    /*
     * The button draws nothing of its own: the picture and the tag stand beside it, hidden from a screen reader, so its name is the
     * whole of what it says (axe's label-content-name-mismatch reads hidden words inside a button as its visible label).
     */
    expect(press).toHaveTextContent(/^$/);
    expect(peek.querySelector('.kb-hand-armed')!.closest('[aria-hidden="true"]')).not.toBeNull();
    expect(peek).toHaveTextContent('Stick Around');
    expect(peek).toHaveTextContent('Armed · pick a post');
    /* Opening again takes the keyboard to the armed card, and the peek is put away. */
    await userEvent.click(hand);
    expect(document.querySelector('.kb-hand-peek')).toBeNull();
    expect(document.activeElement).toBe(card(STICK));
    /* Pressing the armed card puts it back and leaves the hand open. */
    await userEvent.click(card(STICK));
    expect(hand).toHaveAttribute('aria-expanded', 'true');
    expect(card(STICK)).toHaveAttribute('aria-pressed', 'false');
    expect(document.querySelector('.kb-hand-peek')).toBeNull();
  });
});

/* A button that opens a compose on post 7 as a post's ghost mark would; the compose's own draw is the card's, so none is mounted here. */
function OpenCompose() {
  const play = usePlay()!;
  const target = { post: { id: 'p7', seq: 7 }, title: 't', author: 'Gloomba', to: '/t/x', plays: {}, know: async () => {} } as unknown as Parameters<typeof play.openCompose>[1];
  return (
    <>
      <button type="button" onClick={() => play.openCompose('stick-around', target)}>Open compose</button>
      <button type="button" onClick={() => play.holdCompose('Leave without playing? Your work isn\'t saved.')}>Hold work</button>
    </>
  );
}

describe('the peek while a compose is open', () => {
  test('says Playing · post #N while one is open, and Armed · pick a post after Esc', async () => {
    setup(<OpenCompose />);
    const hand = await handButton();
    await userEvent.click(hand);
    await userEvent.click(card(STICK));
    expect(document.querySelector('.kb-hand-peek')).toHaveTextContent('Armed · pick a post');
    await userEvent.click(screen.getByRole('button', { name: 'Open compose' }));
    expect(document.querySelector('.kb-hand-peek')).toHaveTextContent('Playing · post #7');
    expect(document.querySelector('.kb-hand-peek')).not.toHaveTextContent('Armed');
    await userEvent.keyboard('{Escape}');
    expect(document.querySelector('.kb-hand-peek')).toHaveTextContent('Armed · pick a post');
  });
});

describe('the peek is a button while a compose is open', () => {
  test('named Playing · card, press to put it back; with work held, a press asks first and the card stays armed until Leave', async () => {
    setup(<OpenCompose />);
    const hand = await handButton();
    await userEvent.click(hand);
    await userEvent.click(card(STICK));
    await userEvent.click(screen.getByRole('button', { name: 'Open compose' }));
    await userEvent.click(screen.getByRole('button', { name: 'Hold work' }));
    const peekButton = screen.getByRole('button', { name: 'Playing · Stick Around, press to put it back' });
    await userEvent.click(peekButton);
    const ask = await screen.findByRole('dialog', { name: 'Leave?' });
    expect(screen.getByRole('button', { name: 'Playing · Stick Around, press to put it back' })).toBeInTheDocument();
    await userEvent.click(within(ask).getByRole('button', { name: 'Leave' }));
    expect(document.querySelector('.kb-hand-peek')).toBeNull();
    expect(hand).toHaveFocus();
  });
});

describe('the hand on the Main board, reopened while it gathers', () => {
  test('it holds the haze under it as a modal does: the page\'s canvas alone, while the tab and the drawer keep moving, and lets go when it closes', async () => {
    setup();
    const hand = await handButton();
    expect(isLayerHeld(PAGE_LAYER), 'the page before the hand opens').toBe(false);
    const asked = holdsAsked.length;
    await userEvent.click(hand);
    expect(holdsAsked.slice(asked), 'the hand asks for a modal hold, and for no other').toEqual([{ kind: 'modal' }]);
    expect(document.documentElement, 'the root is marked held').toHaveAttribute('data-kb-smoke-held');
    expect(isLayerHeld(PAGE_LAYER), 'the page, held under the open hand').toBe(true);
    expect(isLayerHeld(CHROME_LAYER), 'the HUD\'s tab and the drawer, which keep moving').toBe(false);
    await userEvent.click(hand);
    expect(isLayerHeld(PAGE_LAYER), 'the page after the hand closes').toBe(false);
    expect(document.documentElement).not.toHaveAttribute('data-kb-smoke-held');
  });

  test('the cards play in again, and when the last gather ends the drawer is hidden, nothing is inert and the hand button has focus', async () => {
    document.documentElement.setAttribute('data-kb-motion', 'full');
    setup();
    const hand = await handButton();
    const drawer = document.querySelector<HTMLElement>('.kb-hand-drawer')!;
    await userEvent.click(hand);
    expect(runs).toHaveLength(2);
    for (const r of runs) expect(r.el.matches('li.kb-hand-card')).toBe(true);
    await act(async () => { for (const r of runs) r.settle(); });
    runs.length = 0;
    /* Close: the cards gather (exits), the drawer stays shown and inert. */
    await userEvent.click(hand);
    const gathering = [...runs];
    expect(gathering).toHaveLength(2);
    expect(drawer.hidden).toBe(false);
    expect(drawer).toHaveAttribute('inert');
    /* Reopen before the gather ends: it is stopped, the cards deal in again (a run from the hand button to the slot) and the drawer is live. */
    await userEvent.click(hand);
    for (const r of gathering) expect(r.stop).toHaveBeenCalledTimes(1);
    const dealing = runs.slice(2);
    expect(dealing).toHaveLength(2);
    for (const r of dealing) expect(r.frames.scale?.[0]).toBe(0.6);
    expect(drawer.hidden).toBe(false);
    expect(drawer).not.toHaveAttribute('inert');
    expect(document.querySelector('.kb-hud')).toHaveAttribute('data-kb-hand-open');
    /* The stopped gather's committed pose is not left on the cards for the deal to start from or to keep: each card is back on its slot's stylesheet. */
    await act(async () => { for (const r of dealing) r.settle(); });
    await waitFor(() => expect(drawer.querySelector<HTMLElement>('li.kb-hand-card')!.style.transform).toBe(''));
    for (const li of drawer.querySelectorAll<HTMLElement>('li.kb-hand-card')) {
      expect(li.style.opacity).toBe('');
      expect(li.style.transform).toBe('');
      expect(getComputedStyle(li).opacity).toBe('1');
    }
    /* Close again, and let every run, the stale ones too, settle. */
    await userEvent.click(hand);
    const last = runs.slice(4);
    expect(last).toHaveLength(2);
    await act(async () => { for (const r of runs) r.settle(); });
    /* A settled gather clears and ends on the next animation frame, as a settled deal does. */
    await waitFor(() => expect(drawer.hidden).toBe(true));
    expect(document.querySelector('[inert]')).toBeNull();
    expect(document.querySelector('.kb-hud')).not.toHaveAttribute('data-kb-hand-open');
    expect(hand).toHaveFocus();
  });
});

describe('the hand on the Main board opens calmly (the phone-hand design, section 1)', () => {
  /* A pointer move on the window at a client point, as the browser's pointermove carries it. */
  const moveTo = (x: number, y: number) => act(() => { window.dispatchEvent(new MouseEvent('pointermove', { clientX: x, clientY: y, bubbles: true })); });

  test('the drawer waits for the pointer to move more than 4px from the press that opened the hand', async () => {
    setup();
    const hand = await handButton();
    fireEvent.pointerDown(hand, { button: 0, clientX: 100, clientY: 100 });
    fireEvent.click(hand);
    const drawer = document.querySelector<HTMLElement>('.kb-hand-drawer')!;
    await waitFor(() => expect(hand).toHaveAttribute('aria-expanded', 'true'));
    expect(drawer).toHaveAttribute('data-kb-hover-waits');
    await moveTo(102, 100);
    expect(drawer).toHaveAttribute('data-kb-hover-waits');
    await moveTo(120, 100);
    expect(drawer).not.toHaveAttribute('data-kb-hover-waits');
  });

  test('a hand opened with no press (a key) loses the wait at the first pointer move, and a close and reopen waits again', async () => {
    setup();
    const hand = await handButton();
    fireEvent.click(hand);
    const drawer = document.querySelector<HTMLElement>('.kb-hand-drawer')!;
    await waitFor(() => expect(drawer).toHaveAttribute('data-kb-hover-waits'));
    await moveTo(1, 1);
    expect(drawer).not.toHaveAttribute('data-kb-hover-waits');
    fireEvent.click(hand);
    fireEvent.click(hand);
    await waitFor(() => expect(drawer).toHaveAttribute('data-kb-hover-waits'));
  });

  test('under a feel the drawer carries data-kb-dealing until the last deal ends, and again until the last gather ends', async () => {
    document.documentElement.setAttribute('data-kb-motion', 'full');
    setup();
    const hand = await handButton();
    const drawer = document.querySelector<HTMLElement>('.kb-hand-drawer')!;
    await userEvent.click(hand);
    expect(runs).toHaveLength(2);
    expect(drawer).toHaveAttribute('data-kb-dealing');
    await act(async () => { runs[0]!.settle(); });
    expect(drawer).toHaveAttribute('data-kb-dealing');
    await act(async () => { runs[1]!.settle(); });
    await waitFor(() => expect(drawer).not.toHaveAttribute('data-kb-dealing'));
    runs.length = 0;
    await userEvent.click(hand);
    expect(runs).toHaveLength(2);
    expect(drawer).toHaveAttribute('data-kb-dealing');
    await act(async () => { for (const r of runs) r.settle(); });
    await waitFor(() => expect(drawer).not.toHaveAttribute('data-kb-dealing'));
  });

  test('a deal that is stopped leaves no mark: the stop itself clears data-kb-dealing, with no play having ended', async () => {
    document.documentElement.setAttribute('data-kb-motion', 'full');
    setup();
    const hand = await handButton();
    const drawer = document.querySelector<HTMLElement>('.kb-hand-drawer')!;
    await userEvent.click(hand);
    expect(runs).toHaveLength(2);
    expect(drawer).toHaveAttribute('data-kb-dealing');
    /* Unmount mid-deal: the drawer's run is stopped, and no fake play has ended, so no card's landing can have cleared the mark. */
    cleanup();
    for (const r of runs) expect(r.stop).toHaveBeenCalledTimes(1);
    expect(drawer).not.toHaveAttribute('data-kb-dealing');
  });

  test('under Off the drawer never carries data-kb-dealing', async () => {
    setup();
    const hand = await handButton();
    const drawer = document.querySelector<HTMLElement>('.kb-hand-drawer')!;
    await userEvent.click(hand);
    expect(drawer).not.toHaveAttribute('data-kb-dealing');
    await userEvent.click(hand);
    expect(drawer).not.toHaveAttribute('data-kb-dealing');
  });
});

/*
 * A card whose gather is in before the last stays gathered, as its gather left it, until the drawer hides: given back to its slot's stylesheet while
 * the last cards still gathered, its eased transform flew it back to its slot at full opacity (#1870). The next opening gives every card back, under a
 * feel and under Off alike, so a hand closed under a feel and opened under Off is not left with its cards unseen at the button.
 */
describe('the hand on the Main board, a gather that is in before the last', () => {
  /* What Motion leaves inline as a gather lands (the stub writes nothing): the card at the hand button, unseen. */
  const land = (r: Run) => { r.el.style.opacity = '0'; r.el.style.transform = 'translateX(300px) translateY(200px) scale(0.6)'; r.settle(); };

  for (const next of ['full', 'reduce'] as const) {
    test(`stays gathered until the drawer hides, and the next opening under ${next === 'full' ? 'a feel' : 'Off'} puts each card back on its slot`, async () => {
      document.documentElement.setAttribute('data-kb-motion', 'full');
      setup();
      const hand = await handButton();
      const drawer = document.querySelector<HTMLElement>('.kb-hand-drawer')!;
      await userEvent.click(hand);
      await act(async () => { for (const r of runs) r.settle(); });
      await waitFor(() => expect(drawer).not.toHaveAttribute('data-kb-dealing'));
      runs.length = 0;
      await userEvent.click(hand);
      const [first, ...rest] = runs;
      expect(rest.length).toBeGreaterThan(0);
      await act(async () => { land(first!); });
      /* The frame after it settles, when an unheld exit is cleared. */
      await act(async () => { await new Promise((r) => requestAnimationFrame(() => r(null))); });
      expect(drawer.hidden, 'the drawer waits on the last gather').toBe(false);
      expect(first!.el.style.opacity, 'the card that is in stays unseen').toBe('0');
      expect(first!.el.style.transform, 'the card that is in stays at the button').toBe('translateX(300px) translateY(200px) scale(0.6)');
      await act(async () => { for (const r of rest) land(r); });
      await waitFor(() => expect(drawer.hidden).toBe(true));
      await act(async () => { document.documentElement.setAttribute('data-kb-motion', next); });
      runs.length = 0;
      await userEvent.click(hand);
      if (next === 'full') await act(async () => { for (const r of runs) r.settle(); });
      await waitFor(() => expect(drawer).not.toHaveAttribute('data-kb-dealing'));
      for (const li of drawer.querySelectorAll<HTMLElement>('li.kb-hand-card')) {
        expect(li.style.opacity).toBe('');
        expect(li.style.transform).toBe('');
        expect(getComputedStyle(li).opacity).toBe('1');
      }
    });
  }
});

describe('the hand on the Main board, a gather stopped by switching motion Off', () => {
  test('the stopped gather gives each card its stylesheet transition back', async () => {
    document.documentElement.setAttribute('data-kb-motion', 'full');
    setup();
    const hand = await handButton();
    await userEvent.click(hand);
    await act(async () => { for (const r of runs) r.settle(); });
    await waitFor(() => expect(document.querySelector<HTMLElement>('li.kb-hand-card')!.style.transition).toBe(''));
    await userEvent.click(hand);
    expect(document.querySelector<HTMLElement>('li.kb-hand-card')!.style.transition).toBe('none');
    await act(async () => { document.documentElement.setAttribute('data-kb-motion', 'reduce'); });
    await userEvent.click(hand);
    for (const li of document.querySelectorAll<HTMLElement>('li.kb-hand-card')) expect(li.style.transition).toBe('');
  });
});

/* Arms a card and opens the hand with it armed, as a keyboard's Esc-less return can: the phone's hand button puts an armed card back, so no press reaches the open hand with a card armed. */
function ArmAndOpen({ card: key }: { readonly card: string }) {
  const play = usePlay()!;
  return <button type="button" onClick={() => { play.arm(key); play.setHandOpen(true); }}>Arm and open</button>;
}

describe('the hand on the Phone board', () => {
  const dialog = () => screen.getByRole('dialog', { name: 'Your hand' });
  const handCard = (name: RegExp) => within(dialog()).getByRole('button', { name });
  const WHOOPS = /^Whoops!, /u;
  /* A press with no pointer, as a keyboard or a reader makes it: it acts on the card whether or not it is in the middle. */
  const activate = (el: HTMLElement) => fireEvent.click(el, { detail: 0 });

  test('the drawer is a Pane, solid and uncut, and its Close and its Vending Machine link are GlassButtons', async () => {
    phone();
    setup();
    await userEvent.click(await handButton());
    const dialog = screen.getByRole('dialog', { name: 'Your hand' });
    expect(dialog).toHaveClass('kb-glass-pane');
    expect(dialog).toHaveAttribute('data-kb-pane', 'pane');
    expect(dialog).toHaveAttribute('data-kb-cut', 'none');
    expect(dialog).toHaveAttribute('data-kb-solid');
    expect(dialog).toHaveAttribute('tabindex', '-1');
    expect(dialog.querySelector(':scope > .kb-glass-pane-face')).not.toBeNull();
    expect(dialog.querySelector(':scope > .kb-glass-pane-edge')).not.toBeNull();
    const close = within(dialog).getByRole('button', { name: 'Close the hand' });
    expect(close).toHaveClass('kb-glass-button', 'kb-hand-close');
    expect(within(dialog).getByRole('link', { name: 'Vending Machine' })).toHaveClass('kb-glass-button');
  });

  test('the sheet has no ground of its own: the heading leans on a solid slab, Close says it stands over the board, and only the foot is glass, on the hand\'s smoke', async () => {
    phone();
    setup();
    await userEvent.click(await handButton());
    const dialog = screen.getByRole('dialog', { name: 'Your hand' });
    expect(dialog.querySelector(':scope > .kb-smoke'), 'the drawer draws no smoke behind the cards').toBeNull();
    const chip = dialog.querySelector('.kb-hand-bar > .kb-hand-head-chip')!;
    expect(chip).not.toBeNull();
    expect(chip).toHaveClass('kb-glass-pane');
    expect(chip).toHaveAttribute('data-kb-pane', 'slab');
    expect(chip).toHaveAttribute('data-kb-cut', 'none');
    expect(chip).toHaveAttribute('data-kb-solid');
    expect(within(chip as HTMLElement).getByRole('heading', { level: 2 })).toHaveTextContent(/^Hand · 3$/u);
    expect(within(dialog).getByRole('button', { name: 'Close the hand' })).toHaveAttribute('data-kb-over');
    const foot = dialog.querySelector<HTMLElement>(':scope > .kb-hand-foot')!;
    expect(foot).not.toBeNull();
    expect(foot).toHaveClass('kb-glass-pane');
    expect(foot).toHaveAttribute('data-kb-solid');
    expect(foot.querySelector(':scope > .kb-smoke[data-kb-surface="hand"]'), 'the foot holds the hand\'s smoke').not.toBeNull();
    expect(within(foot).getByRole('link', { name: 'Vending Machine' })).toBeInTheDocument();
    expect(foot.querySelector('.kb-hand-says')).not.toBeNull();
    expect(foot.contains(dialog.querySelector('.kb-hand-cards')), 'the cards stand clear of the foot').toBe(false);
  });

  test('a press on the bare board along the row of cards closes the hand, as a press beside the sheet\'s other parts does; a press on a card does not', async () => {
    phone();
    setup();
    await userEvent.click(await handButton());
    const row = dialog().querySelector<HTMLElement>('.kb-hand-cards')!;
    fireEvent.pointerDown(row.querySelector('li')!);
    fireEvent.click(row.querySelector('li')!);
    expect(dialog(), 'a press on a card\'s own box').toBeInTheDocument();
    /* A slow press on a side card brings it to the middle under the pointer: begun on the card, it ends on the bare row, where the click lands. */
    fireEvent.pointerDown(row.querySelector('li')!);
    fireEvent.click(row);
    expect(dialog(), 'a press begun on a card and ended on the bare row').toBeInTheDocument();
    fireEvent.pointerDown(row);
    fireEvent.click(row);
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Your hand' })).toBeNull());
    expect(await handButton()).toHaveFocus();
  });

  test('on the Main board the foot is no box: a refusal in it stands on the drawer\'s grid, and its face, edge and smoke are not drawn', () => {
    const css = readFileSync('engine/ui/frame/frame.css', 'utf8').replace(/\/\*[\s\S]*?\*\//gu, '');
    expect(css).toMatch(/:where\(:root:not\(\[data-kb-layout='phone'\]\)\) \.kb-hand-foot \{\s*display:\s*contents;\s*\}/u);
    for (const part of ['.kb-glass-pane-face', '.kb-glass-pane-edge', '.kb-smoke']) expect(css).toContain(`:where(:root:not([data-kb-layout='phone'])) .kb-hand-foot > ${part}`);
  });

  test('the sheet\'s rules: the drawer draws no ground, face or edge on the phone; the foot reaches through its padding to the shoulder line; presses beside the parts reach the backdrop', () => {
    const css = readFileSync('engine/ui/frame/frame.css', 'utf8').replace(/\/\*[\s\S]*?\*\//gu, '');
    const body = (selector: string) => {
      const at = css.indexOf(`${selector} {`);
      return at < 0 ? '' : css.slice(at, css.indexOf('}', at));
    };
    const sheet = body(":where(:root[data-kb-layout='phone']) .kb-hand-drawer.kb-glass-pane");
    expect(sheet).toMatch(/background:\s*transparent;/u);
    expect(sheet).not.toMatch(/border-top:/u);
    expect(sheet).toMatch(/pointer-events:\s*none;/u);
    expect(css).toMatch(/:where\(:root\[data-kb-layout='phone'\]\) \.kb-hand-drawer > \.kb-glass-pane-face,\s*:where\(:root\[data-kb-layout='phone'\]\) \.kb-hand-drawer > \.kb-glass-pane-edge \{\s*display:\s*none;/u);
    const foot = body(":where(:root[data-kb-layout='phone']) .kb-hand-foot");
    expect(foot).toMatch(/margin-bottom:\s*calc\(-1 \* \(var\(--tab-h\) \+ var\(--kb-glass-space-m\)\)\);/u);
    expect(foot).toMatch(/padding-bottom:\s*calc\(var\(--tab-h\) \+ var\(--kb-glass-space-m\)\);/u);
    expect(foot).toMatch(/border-top:\s*var\(--kb-glass-line-edge\) solid var\(--kb-glass-edge-hi\);/u);
    /* Each part takes its own presses again. */
    expect(css).toMatch(/:where\(:root\[data-kb-layout='phone'\]\) :is\(\.kb-hand-head-chip, \.kb-hand-close, \.kb-hand-cards, \.kb-hand-empty, \.kb-hand-foot\) \{\s*pointer-events:\s*auto;/u);
  });

  test('the drawer is a Pane, whose own class would lift its desk rule over `[hidden]`, so the hidden rule names the pane too (a closed drawer shows no fan)', () => {
    const css = readFileSync('engine/ui/frame/frame.css', 'utf8');
    expect(css).toMatch(/\.kb-hand-drawer\.kb-glass-pane\[hidden\]\s*\{\s*display:\s*none;/u);
    expect(css).toMatch(/\.kb-hand-drawer\.kb-glass-pane\s*\{\s*position:\s*fixed;/u);
  });

  test('the drawer, which draws nothing on the phone either, is never a light receiver there: its heading slab is (the light, below)', async () => {
    const register = vi.spyOn(light, 'register');
    phone();
    setup();
    const hand = await handButton();
    const drawerEl = () => document.querySelector('.kb-hand-drawer');
    await userEvent.click(hand);
    expect(register.mock.calls.some(([el]) => el === drawerEl())).toBe(false);
    expect(register.mock.calls.some(([el]) => el === drawerEl()!.querySelector('.kb-hand-head-chip'))).toBe(true);
    register.mockRestore();
  });

  test('is a modal dialog: named Your hand, aria-modal, the HUD marked, and the backdrop there', async () => {
    phone();
    setup();
    await userEvent.click(await handButton());
    expect(dialog()).toHaveAttribute('aria-modal', 'true');
    expect(document.querySelector('.kb-hud')).toHaveAttribute('data-kb-hand-open');
    expect(document.querySelector('.kb-hand-backdrop')).not.toBeNull();
  });

  test('the plate, the aura, Alerts and Menu are inert while it is open, and the hand button is not', async () => {
    phone();
    setup();
    await userEvent.click(await handButton());
    const hud = document.querySelector('.kb-hud')!;
    for (const sel of ['.kb-hud-plate', '.kb-hud-aura', '.kb-hud-menu', '.kb-hud-alerts']) expect(hud.querySelector(sel), sel).toHaveAttribute('inert');
    expect(hud.querySelector('.kb-hud-hand')).not.toHaveAttribute('inert');
  });

  test('a press on one of the HUD\'s faded parts closes the hand through the same dismissal, focuses the hand button, and nothing stays inert', async () => {
    const under = vi.fn();
    phone();
    setup(<button type="button" onClick={under}>beneath</button>);
    const hand = await handButton();
    await userEvent.click(hand);
    fireEvent.pointerDown(document.querySelector('.kb-hud-plate')!, { button: 0 });
    expect(hand).toHaveAttribute('aria-expanded', 'false');
    expect(hand).toHaveFocus();
    expect(document.querySelector('[inert]')).toBeNull();
    expect(document.querySelector('.kb-hud')).not.toHaveAttribute('data-kb-hand-open');
    /* The press's own click is swallowed once, as on a backdrop press. */
    fireEvent.click(screen.getByRole('button', { name: 'beneath' }));
    expect(under).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'beneath' }));
    expect(under).toHaveBeenCalledTimes(1);
  });

  test('a close interrupted by a reopen leaves the dialog shown with the first card focused, and a last close leaves nothing inert and the focus on the hand button', async () => {
    document.documentElement.setAttribute('data-kb-motion', 'full');
    phone();
    setup();
    const hand = await handButton();
    const drawer = document.querySelector<HTMLElement>('.kb-hand-drawer')!;
    await userEvent.click(hand);
    await act(async () => { for (const r of runs) r.settle(); });
    runs.length = 0;
    await userEvent.click(hand);
    expect(drawer.hidden).toBe(false);
    expect(drawer).toHaveAttribute('inert');
    const closing = [...runs];
    await userEvent.click(hand);
    for (const r of closing) expect(r.stop).toHaveBeenCalledTimes(1);
    expect(dialog()).toBeVisible();
    expect(drawer).not.toHaveAttribute('inert');
    expect(document.activeElement).toBe(dialog().querySelector('li.kb-hand-card > button'));
    await userEvent.click(hand);
    await act(async () => { for (const r of runs) r.settle(); });
    await waitFor(() => expect(drawer.hidden).toBe(true));
    expect(document.querySelector('[inert]')).toBeNull();
    expect(document.querySelector('.kb-hud')).not.toHaveAttribute('data-kb-hand-open');
    expect(hand).toHaveFocus();
  });

  test('a pointer press on the backdrop closes the hand and focuses the hand button, and nothing stays inert', async () => {
    phone();
    setup();
    const hand = await handButton();
    await userEvent.click(hand);
    fireEvent.pointerDown(document.querySelector('.kb-hand-backdrop')!, { button: 0 });
    expect(hand).toHaveAttribute('aria-expanded', 'false');
    expect(hand).toHaveFocus();
    expect(document.querySelector('.kb-hand-backdrop')).toBeNull();
    expect(document.querySelector('[inert]')).toBeNull();
    expect(document.querySelector('.kb-hud')).not.toHaveAttribute('data-kb-hand-open');
  });

  test('Esc closes it and focuses the hand button', async () => {
    phone();
    setup();
    const hand = await handButton();
    await userEvent.click(hand);
    await userEvent.keyboard('{Escape}');
    expect(hand).toHaveAttribute('aria-expanded', 'false');
    expect(hand).toHaveFocus();
    expect(document.querySelector('[inert]')).toBeNull();
  });

  test('opening takes focus to the first card, and with Whoops! armed to the Whoops! card', async () => {
    phone();
    setup();
    const hand = await handButton();
    await userEvent.click(hand);
    expect(document.activeElement).toBe(dialog().querySelector('li.kb-hand-card > button'));
    await userEvent.click(within(dialog()).getByRole('button', { name: 'Close the hand' }));
    cleanup();
    setup(<ArmAndOpen card="stick-around" />);
    await userEvent.click(await screen.findByRole('button', { name: 'Arm and open' }));
    expect(document.activeElement).toBe(handCard(/^Stick Around, /u));
    cleanup();
    setup(<ArmAndOpen card="whoops" />);
    await userEvent.click(await screen.findByRole('button', { name: 'Arm and open' }));
    expect(document.activeElement).toBe(handCard(WHOOPS));
  });

  test('pressing the armed card puts it back and leaves the dialog open; pressing another card arms it, closes the dialog and the hand button says Armed', async () => {
    phone();
    setup(<ArmAndOpen card="whoops" />);
    await userEvent.click(await screen.findByRole('button', { name: 'Arm and open' }));
    activate(handCard(WHOOPS));
    expect(dialog()).toBeVisible();
    expect(handCard(WHOOPS)).toHaveAttribute('aria-pressed', 'false');
    activate(handCard(STICK));
    expect(screen.queryByRole('dialog', { name: 'Your hand' })).toBeNull();
    const hand = screen.getByRole('button', { name: 'Armed · Stick Around, press to put it back' });
    expect(hand).toHaveTextContent('Armed · Stick Around');
    expect(hand).toHaveFocus();
    expect(document.querySelector('[inert]')).toBeNull();
    expect(document.querySelector('.kb-hand-peek')).toBeNull();
  });

  test('Tab wraps inside the dialog: from the Vending Machine button to the first part, and Shift+Tab back', async () => {
    phone();
    setup();
    await userEvent.click(await handButton());
    const close = within(dialog()).getByRole('button', { name: 'Close the hand' });
    const vending = within(dialog()).getByRole('link', { name: 'Vending Machine' });
    vending.focus();
    await userEvent.tab();
    expect(document.activeElement).toBe(close);
    await userEvent.tab({ shift: true });
    expect(document.activeElement).toBe(vending);
  });

  test('under a feel the sheet plays and only the cards in the row\'s width are dealt; a stopped deal leaves no inline transform', async () => {
    document.documentElement.setAttribute('data-kb-motion', 'full');
    phone();
    /* jsdom lays nothing out: the row is 300px wide, the Whoops! card stands in it and the Stick Around card beyond it. */
    const at = (left: number, width: number) => ({ left, right: left + width, top: 0, bottom: 100, width, height: 100, x: left, y: 0, toJSON: () => ({}) }) as DOMRect;
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      if (this.matches('ul.kb-hand-cards')) return at(0, 300);
      if (this.matches('[data-kb-card="whoops"]')) return at(100, 104);
      if (this.matches('[data-kb-card="stick-around"]')) return at(500, 104);
      return at(0, 100);
    });
    setup();
    const hand = await handButton();
    await userEvent.click(hand);
    const drawer = document.querySelector<HTMLElement>('.kb-hand-drawer')!;
    const cards = runs.filter((r) => r.el.matches('li.kb-hand-card'));
    expect(cards.map((r) => r.el.dataset.kbCard)).toEqual(['whoops']);
    expect(runs.some((r) => r.el === drawer)).toBe(true);
    /* The deal's turn is 0: the pose's rotation is the card's own `rotate`. */
    expect(cards[0]!.frames.rotate).toEqual([0, 0]);
    expect(drawer).toHaveAttribute('data-kb-dealing');
    /* Motion goes Off mid-deal: the run is stopped, its committed pose is not left on any card, and the mark is gone. */
    await act(async () => { document.documentElement.setAttribute('data-kb-motion', 'reduce'); });
    await userEvent.click(hand);
    for (const li of drawer.querySelectorAll<HTMLElement>('li.kb-hand-card')) {
      expect(li.style.transform).toBe('');
      expect(li.style.opacity).toBe('');
    }
    expect(drawer).not.toHaveAttribute('data-kb-dealing');
    expect(drawer.hidden).toBe(true);
  });

  test('a sheet entrance stopped by motion going Off, then a close and a reopen, leaves no inline opacity, transform, filter or clip-path on the drawer', async () => {
    document.documentElement.setAttribute('data-kb-motion', 'full');
    phone();
    setup();
    const hand = await handButton();
    const drawer = document.querySelector<HTMLElement>('.kb-hand-drawer')!;
    await userEvent.click(hand);
    const sheet = runs.find((r) => r.el === drawer)!;
    expect(sheet).toBeDefined();
    const bare = (when: string) => { for (const p of ['opacity', 'transform', 'filter', 'clip-path']) expect(drawer.style.getPropertyValue(p), `${p} ${when}`).toBe(''); };
    /* Motion goes Off mid-entrance and the hand is closed: the stop committed the pose it had reached, and none of it is left. */
    await act(async () => { document.documentElement.setAttribute('data-kb-motion', 'reduce'); });
    await userEvent.click(hand);
    expect(sheet.stop).toHaveBeenCalledTimes(1);
    bare('after the close');
    await userEvent.click(hand);
    bare('after the reopen');
  });

  test('a reopen during the sheet\'s exit starts clean: nothing the stopped exit committed is left on the drawer', async () => {
    document.documentElement.setAttribute('data-kb-motion', 'full');
    phone();
    setup();
    const hand = await handButton();
    const drawer = document.querySelector<HTMLElement>('.kb-hand-drawer')!;
    await userEvent.click(hand);
    await act(async () => { for (const r of runs) r.settle(); });
    runs.length = 0;
    await userEvent.click(hand);
    const exit = runs.find((r) => r.el === drawer)!;
    await userEvent.click(hand);
    expect(exit.stop).toHaveBeenCalledTimes(1);
    for (const p of ['opacity', 'transform', 'filter', 'clip-path']) expect(drawer.style.getPropertyValue(p), p).toBe('');
  });

  test('a close with two visible cards: the sheet\'s exit ends no sooner than the last card\'s gather, so the sheet is never back at full opacity while a card is still landing', async () => {
    document.documentElement.setAttribute('data-kb-motion', 'full');
    phone();
    const at = (left: number, width: number) => ({ left, right: left + width, top: 0, bottom: 100, width, height: 100, x: left, y: 0, toJSON: () => ({}) }) as DOMRect;
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      if (this.matches('ul.kb-hand-cards')) return at(0, 400);
      if (this.matches('[data-kb-card="whoops"]')) return at(20, 104);
      if (this.matches('[data-kb-card="stick-around"]')) return at(200, 104);
      return at(0, 100);
    });
    setup();
    const hand = await handButton();
    const drawer = document.querySelector<HTMLElement>('.kb-hand-drawer')!;
    await userEvent.click(hand);
    await act(async () => { for (const r of runs) r.settle(); });
    runs.length = 0;
    await userEvent.click(hand);
    const sheet = runs.find((r) => r.el === drawer)!;
    const gathers = runs.filter((r) => r.el.matches('li.kb-hand-card'));
    expect(gathers).toHaveLength(2);
    const ends = (r: Run) => (r.transition?.delay ?? 0) + (r.transition?.duration ?? 0);
    const lastCard = Math.max(...gathers.map(ends));
    /* The staggered gather really is longer than one exit, or this proves nothing. */
    expect(lastCard).toBeGreaterThan(sheet.transition?.duration ?? 0);
    /* The sheet leaves with the last card: it holds until the cards are on their way, then ends when the last lands. */
    expect(ends(sheet)).toBeCloseTo(lastCard, 6);
    /* The cards land first, the sheet's exit ends with them: the drawer stays shown, inert and exiting until both are done, never as an open sheet. */
    expect(drawer).toHaveAttribute('data-kb-exiting', '');
    await act(async () => { for (const r of gathers) r.settle(); sheet.settle(); });
    await waitFor(() => expect(drawer.hidden).toBe(true));
    /* A reopen in the window shows the sheet normally, with nothing the stopped exit left. */
    await userEvent.click(hand);
    expect(drawer.hidden).toBe(false);
    expect(drawer).not.toHaveAttribute('data-kb-exiting');
    for (const p of ['opacity', 'transform', 'filter', 'clip-path']) expect(drawer.style.getPropertyValue(p), p).toBe('');
  });

  test('the drawer carries the HUD\'s four tab points, since it is a sibling of the HUD\'s section and inherits nothing from it', async () => {
    phone();
    vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
    const rect = (left: number, width: number) => ({ x: left, y: 0, left, top: 0, right: left + width, bottom: 40, width, height: 40, toJSON: () => ({}) }) as DOMRect;
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      if (this.matches('section[aria-label="Game HUD"]')) return rect(0, 390);
      if (this.matches('.kb-hud-aura')) return rect(100, 100);
      return rect(0, 0);
    });
    setup();
    await userEvent.click(await handButton());
    const hud = screen.getByRole('region', { name: 'Game HUD' });
    const drawer = document.querySelector('.kb-hand-drawer') as HTMLElement;
    await waitFor(() => expect(hud.style.getPropertyValue('--tab-b')).not.toBe(''));
    for (const v of ['--tab-a', '--tab-b', '--tab-c', '--tab-d', '--tab-h']) {
      expect(hud.style.getPropertyValue(v), `the HUD's ${v}`).not.toBe('');
      expect(drawer.style.getPropertyValue(v), v).toBe(hud.style.getPropertyValue(v));
    }
  });

  test('the sheet\'s rule: its foot is the shoulder line, cut along the tab and padded by the tab and the glass\'s medium space', () => {
    const css = readFileSync('engine/ui/frame/frame.css', 'utf8');
    const rule = css.match(/:where\(:root\[data-kb-layout='phone'\]\) \.kb-hand-drawer\.kb-glass-pane \{[^}]*\}/u)?.[0] ?? '';
    expect(rule).toMatch(/bottom:\s*calc\(var\(--kb-hud-measured, 124px\) - var\(--tab-h\)\)/u);
    /* The top stays at 47: the foot's padding (the tab and the medium space) is taken off the room above the tab's top. */
    expect(rule).toMatch(/max-height:\s*calc\(100dvh - var\(--kb-hud-measured, 124px\) - 48px - var\(--kb-glass-space-m\)\);/u);
    expect(rule.replace(/\s+/gu, ' ')).toContain(
      'clip-path: polygon( 0 0, 100% 0, 100% 100%, var(--tab-d) 100%, var(--tab-c) calc(100% - var(--tab-h)), var(--tab-b) calc(100% - var(--tab-h)), var(--tab-a) 100%, 0 100% );',
    );
    /* A focused control scrolled into view stops above the tab, not under its cut. */
    expect(rule).toMatch(/scroll-padding-bottom:\s*calc\(var\(--tab-h\) \+ var\(--kb-glass-space-m\)\);/u);
    expect(rule).toMatch(/padding-bottom:\s*calc\(var\(--tab-h\) \+ var\(--kb-glass-space-m\)\)/u);
  });

  test('while a compose is open the hand button says Playing, and pressing it puts the card back', async () => {
    phone();
    setup(<OpenCompose />);
    await userEvent.click(await handButton());
    /* A pointer press on a card that is not in the middle only brings it there; the press with no pointer acts on it. */
    activate(handCard(STICK));
    expect(screen.getByRole('button', { name: 'Armed · Stick Around, press to put it back' })).toHaveTextContent('Armed · Stick Around');
    await userEvent.click(screen.getByRole('button', { name: 'Open compose' }));
    const playing = screen.getByRole('button', { name: 'Playing · Stick Around, press to put it back' });
    expect(playing).toHaveTextContent('Playing · Stick Around');
    await userEvent.click(playing);
    expect(await handButton()).toBeInTheDocument();
  });
});
