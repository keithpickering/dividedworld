/**
 * The tips' frame (docs/plans/2026-11-02-onboarding-plan.md, Task 4): the page shows one tip, never while the player types or a game
 * effect holds the screen, only while the account's tips are on and the key is unseen; Got it and Skip all tips write the account;
 * the spotlight is a dialog that holds focus and answers Escape; and the card cues share the page's budget and obey Skip.
 */
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useEffect, useRef, useState, type ReactElement } from 'react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { axeViolations, describeViolations } from '../a11y.ts';
import type { CardUi } from '../cards/types.ts';
import type { Fake } from '../data/fake.ts';
import { FIELD_PLACED } from '../glass/field.ts';
import { LAYER_RESTED } from '../glass/layer.tsx';
import { Modal } from '../modal.tsx';
import { buildWorld, renderIn, testInstance } from '../test-world.tsx';
import { ThreadScreen } from '../thread/Thread.tsx';
import type { TipKey } from './keys.ts';
import { TipsProvider, useHoldScreen, useTip, useTipsStore, type TipOptions } from './Tips.tsx';
import { LoadedThread } from '../loaded.tsx';
import { stubViewport, type Viewport } from '../cards/cue-view-fake.ts';
import { CUE_DELAY_MS } from '../cards/cues.ts';

/* The landing's host has its own tests (cards/Landing.test.tsx). Here none watches the posts' areas, so what the page's observer is told to watch is the cue's alone. */
vi.mock('../cards/Landing.tsx', () => ({ Landing: () => null }));

beforeEach(() => { Element.prototype.scrollIntoView = vi.fn(); localStorage.clear(); });
afterEach(() => { vi.restoreAllMocks(); });

/** A control that wants a tip, pointing at itself. */
function Wants({ tip, options, label = tip }: { readonly tip: TipKey; readonly options?: TipOptions; readonly label?: string }) {
  const el = useRef<HTMLButtonElement>(null);
  useTip(tip, el, options);
  return <button type="button" ref={el}>{`target ${label}`}</button>;
}

const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 25)); });
const dialog = () => screen.queryByRole('dialog');

function signedIn(): Fake {
  const fake = buildWorld();
  fake.signInAs(fake.seed.account('me'));
  return fake;
}
const open = (fake: Fake, ui: ReactElement, options: Parameters<typeof renderIn>[2] = {}) => renderIn(fake, <TipsProvider>{ui}</TipsProvider>, options);

describe('the page shows one tip', () => {
  test('two tips wanted on one load show one, and the other waits for the next load', async () => {
    const fake = signedIn();
    open(fake, <><Wants tip="grid" /><Wants tip="ghost" /></>);
    const first = await screen.findByRole('dialog', { name: 'Title of grid' });
    expect(screen.getAllByRole('dialog')).toHaveLength(1);
    await userEvent.click(within(first).getByRole('button', { name: 'Got it' }));
    await settle();
    expect(dialog()).toBeNull();
    expect((await fake.preferences()).tipsSeen).toEqual(['grid']);
  });

  test('a tip already seen does not show, and the one after it does', async () => {
    const fake = signedIn();
    await fake.seeTip('grid');
    open(fake, <><Wants tip="grid" /><Wants tip="ghost" /></>);
    expect(await screen.findByRole('dialog', { name: 'Title of ghost' })).toBeInTheDocument();
  });

  test('the steps of one group take turns, each "N of 3", on the page\'s one budget', async () => {
    const fake = signedIn();
    const step = (n: number) => ({ group: 'tour', step: { n, of: 3 } });
    open(fake, <><Wants tip="tour-plate" options={step(1)} /><Wants tip="tour-orbs" options={step(2)} /><Wants tip="grid" /></>);
    const one = await screen.findByRole('dialog', { name: 'Title of tour-plate' });
    expect(within(one).getByText(/1 of 3/u)).toBeInTheDocument();
    await userEvent.click(within(one).getByRole('button', { name: 'Got it' }));
    const two = await screen.findByRole('dialog', { name: 'Title of tour-orbs' });
    expect(within(two).getByText(/2 of 3/u)).toBeInTheDocument();
    await userEvent.click(within(two).getByRole('button', { name: 'Got it' }));
    await settle();
    expect(dialog(), 'the grid tip is another group, so it waits for the next load').toBeNull();
  });

  test('a tip wanted while a textarea has focus waits for the next load', async () => {
    const fake = signedIn();
    open(fake, <><textarea aria-label="Reply" autoFocus /><Wants tip="grid" /></>);
    await settle();
    expect(screen.getByRole('textbox', { name: 'Reply' })).toHaveFocus();
    expect(dialog()).toBeNull();
    expect((await fake.preferences()).tipsSeen, 'a tip that waits is not seen').toEqual([]);
  });

  test('nor while focus is in a contenteditable', async () => {
    const fake = signedIn();
    open(fake, <><div contentEditable suppressContentEditableWarning tabIndex={0} role="textbox" aria-label="Editor" data-testid="ce" /><Wants tip="grid" /></>);
    act(() => { screen.getByTestId('ce').focus(); });
    await settle();
    expect(dialog()).toBeNull();
  });

  test('a tip wanted while a game effect holds the screen waits for the next load', async () => {
    const fake = signedIn();
    function Takeover() {
      const hold = useHoldScreen();
      useEffect(() => { hold(true); }, [hold]);
      return null;
    }
    open(fake, <><Takeover /><Wants tip="grid" /></>);
    await settle();
    expect(dialog()).toBeNull();
  });

  test('a hold that begins while a tip is up hides it, and the tip comes back, unseen, when the hold lets go', async () => {
    const fake = signedIn();
    let setHeld: (held: boolean) => void = () => {};
    function Takeover() {
      const hold = useHoldScreen();
      setHeld = hold;
      return null;
    }
    open(fake, <><Takeover /><Wants tip="grid" /></>);
    expect(await screen.findByRole('dialog', { name: 'Title of grid' })).toBeInTheDocument();
    act(() => { setHeld(true); });
    await settle();
    expect(dialog(), 'no tip over a held screen').toBeNull();
    expect((await fake.preferences()).tipsSeen, 'hidden by the hold, not seen').toEqual([]);
    act(() => { setHeld(false); });
    expect(await screen.findByRole('dialog', { name: 'Title of grid' })).toBeInTheDocument();
  });

  test('a tip is not shown over an open modal', async () => {
    const fake = signedIn();
    open(fake, <><Modal title="Something else" onClose={() => {}}>Words.</Modal><Wants tip="grid" /></>);
    await settle();
    expect(screen.getAllByRole('dialog')).toHaveLength(1);
    expect(screen.queryByRole('dialog', { name: 'Title of grid' })).toBeNull();
  });

  test('with tips off nothing shows, and nothing is written', async () => {
    const fake = signedIn();
    await fake.skipTips();
    const see = vi.spyOn(fake, 'seeTip');
    open(fake, <Wants tip="grid" />);
    await settle();
    expect(dialog()).toBeNull();
    expect(see).not.toHaveBeenCalled();
  });

  test('a session that changes to another account under the page decides that account\'s tips afresh, not with the last one\'s', async () => {
    /* The board's frame stays mounted across a change of account (another tab signs someone else in, a device two players share), and so
       does the provider: what it decided for the account before (a tip dropped as seen, the page's budget spent) is that account's alone. */
    const fake = buildWorld();
    const seasoned = fake.seed.account('seasoned');
    const fresh = fake.seed.account('fresh');
    fake.signInAs(seasoned);
    await fake.seeTip('grid');
    open(fake, <Wants tip="grid" />);
    await settle();
    expect(dialog(), 'seen by the first account').toBeNull();
    act(() => { fake.signInAs(fresh); });
    expect(await screen.findByRole('dialog', { name: 'Title of grid' })).toBeInTheDocument();
  });

  test('a visitor, with no account to remember a tip on, sees none', async () => {
    const fake = buildWorld();
    open(fake, <Wants tip="grid" />);
    await settle();
    expect(dialog()).toBeNull();
  });
});

describe('Got it and Skip all tips', () => {
  test('Got it sees the tip on the account', async () => {
    const fake = signedIn();
    open(fake, <Wants tip="ghost" />);
    await userEvent.click(await screen.findByRole('button', { name: 'Got it' }));
    await waitFor(async () => expect((await fake.preferences()).tipsSeen).toEqual(['ghost']));
    expect(dialog()).toBeNull();
  });

  test('Skip all tips turns every tip off on the account, and nothing shows again until they are restored', async () => {
    const fake = signedIn();
    const view = open(fake, <Wants tip="grid" />);
    await userEvent.click(await screen.findByRole('button', { name: 'Skip all tips' }));
    await waitFor(async () => expect((await fake.preferences()).tips).toBe('off'));
    expect(dialog()).toBeNull();
    view.unmount();
    open(fake, <Wants tip="ghost" />);
    await settle();
    expect(dialog(), 'the next load').toBeNull();
    await fake.restoreTips();
    view.unmount();
    open(fake, <Wants tip="ghost" />);
    expect(await screen.findByRole('dialog', { name: 'Title of ghost' })).toBeInTheDocument();
  });

  test('Escape is Skip all tips', async () => {
    const fake = signedIn();
    open(fake, <Wants tip="grid" />);
    await screen.findByRole('dialog');
    await userEvent.keyboard('{Escape}');
    await waitFor(async () => expect((await fake.preferences()).tips).toBe('off'));
    expect(dialog()).toBeNull();
    expect((await fake.preferences()).tipsSeen, 'Skip is not Got it').toEqual([]);
  });
});

describe('the spotlight', () => {
  test('is a modal dialog named by its title and described by its line, and starts on Got it', async () => {
    const fake = signedIn();
    open(fake, <Wants tip="grid" />);
    const box = await screen.findByRole('dialog', { name: 'Title of grid' });
    expect(box).toHaveAttribute('aria-modal', 'true');
    expect(box).toHaveAccessibleDescription('The line of grid.');
    expect(screen.getByRole('button', { name: 'Got it' })).toHaveFocus();
  });

  test('holds focus inside on Tab and Shift+Tab, and gives it back to where it was', async () => {
    const fake = signedIn();
    open(fake, <><button type="button" autoFocus>Opener</button><Wants tip="grid" /></>);
    const got = await screen.findByRole('button', { name: 'Got it' });
    const skip = screen.getByRole('button', { name: 'Skip all tips' });
    expect(got).toHaveFocus();
    await userEvent.tab();
    expect(skip).toHaveFocus();
    await userEvent.tab();
    expect(got).toHaveFocus();
    await userEvent.tab({ shift: true });
    expect(skip).toHaveFocus();
    await userEvent.tab({ shift: true });
    expect(got).toHaveFocus();
    await userEvent.click(got);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Opener' })).toHaveFocus());
  });

  test('the page behind it cannot be reached', async () => {
    const fake = signedIn();
    const view = open(fake, <Wants tip="grid" />);
    await screen.findByRole('dialog');
    expect(view.container).toHaveAttribute('inert');
  });

  test('cuts the target out of the dim and rings it, and follows the target when the page scrolls', async () => {
    const fake = signedIn();
    let rect = { left: 100, top: 200, width: 50, height: 30 };
    const spy = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      const r = this.textContent === 'target grid' ? rect : { left: 0, top: 0, width: 0, height: 0 };
      return { ...r, x: r.left, y: r.top, right: r.left + r.width, bottom: r.top + r.height, toJSON: () => r } as DOMRect;
    });
    open(fake, <Wants tip="grid" />);
    await screen.findByRole('dialog');
    const ring = () => document.querySelector<HTMLElement>('.kb-tips-ring')!;
    expect([ring().style.left, ring().style.top, ring().style.width, ring().style.height]).toEqual(['94px', '194px', '62px', '42px']);
    const dim = document.querySelector<HTMLElement>('.kb-tips-dim')!;
    expect(dim.getAttribute('style') ?? dim.style.cssText).toMatch(/evenodd|clip-path/u);
    rect = { left: 100, top: 120, width: 50, height: 30 };
    act(() => { fireEvent.scroll(window); });
    await frames();
    expect(ring().style.top).toBe('114px');
    spy.mockRestore();
  });

  /* An overlay that grows moves its target without the target changing size or the page scrolling (the React picker when the control hints appear
     under a tablet's first arrow press): the overlay says it has placed itself again (FIELD_PLACED), and the ring follows. */
  /* The React menu grows out of its button as the tip about its grid opens: measured on the way, the grid is smaller than it comes to rest (issue #2691). */
  test.each([['places itself again', FIELD_PLACED], ['comes to rest at the end of its entrance', LAYER_RESTED]])('follows the target when the overlay holding it %s', async (_what, event) => {
    const fake = signedIn();
    let rect = { left: 100, top: 200, width: 50, height: 30 };
    const spy = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      const r = this.textContent === 'target grid' ? rect : { left: 0, top: 0, width: 0, height: 0 };
      return { ...r, x: r.left, y: r.top, right: r.left + r.width, bottom: r.top + r.height, toJSON: () => r } as DOMRect;
    });
    open(fake, <Wants tip="grid" />);
    await screen.findByRole('dialog');
    rect = { left: 100, top: 144, width: 50, height: 30 };
    act(() => { window.dispatchEvent(new Event(event)); });
    await act(async () => { await new Promise((r) => requestAnimationFrame(() => r(null))); });
    expect(document.querySelector<HTMLElement>('.kb-tips-ring')!.style.top).toBe('138px');
    spy.mockRestore();
  });

  test.each([FIELD_PLACED, LAYER_RESTED])('stops hearing an overlay\'s %s once it closes', async (event) => {
    const added = vi.spyOn(window, 'addEventListener');
    const removed = vi.spyOn(window, 'removeEventListener');
    const view = open(signedIn(), <Wants tip="grid" />);
    await screen.findByRole('dialog');
    const heard = (calls: readonly (readonly unknown[])[]) => new Set(calls.filter(([type]) => type === event).map(([, listener]) => listener));
    const ours = heard(added.mock.calls);
    expect(ours.size).toBeGreaterThan(0);
    view.unmount();
    expect(heard(removed.mock.calls)).toEqual(ours);
    added.mockRestore();
    removed.mockRestore();
  });

  /* On a phone at large text the words can need more than the room over the HUD: they scroll, and only then are they a stop for Tab (issue #2502). jsdom lays nothing out, so their sizes are given. */
  test('the words are a stop for Tab only while they need more than their room, and the buttons stand outside what scrolls', async () => {
    let need = 400;
    const watched: { readonly on: Element[]; readonly told: () => void }[] = [];
    vi.stubGlobal('ResizeObserver', class { readonly on: Element[] = []; constructor(told: () => void) { watched.push({ on: this.on, told }); } observe(el: Element) { this.on.push(el); } unobserve() {} disconnect() { this.on.length = 0; } });
    const more = vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockImplementation(function (this: HTMLElement) { return this.classList.contains('kb-tips-words') ? need : 0; });
    const room = vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(function (this: HTMLElement) { return this.classList.contains('kb-tips-words') ? 200 : 0; });
    try {
      const step = (n: number) => ({ group: 'tour', step: { n, of: 2 } });
      const view = open(signedIn(), <><Wants tip="tour-plate" options={step(1)} /><Wants tip="tour-orbs" options={step(2)} /></>);
      const box = await screen.findByRole('dialog', { name: 'Title of tour-plate' });
      expect(box, 'the panel takes focus without being a stop').toHaveAttribute('tabindex', '-1');
      const words = box.querySelector<HTMLElement>('.kb-tips-words')!;
      expect(words).toHaveAttribute('tabindex', '0');
      expect(within(box).getByRole('group', { name: 'Title of tour-plate' }), 'named, so a reader who tabs to it hears what it is').toBe(words);
      expect(within(words).getByRole('heading', { name: 'Title of tour-plate' })).toBeInTheDocument();
      expect(within(words).queryByRole('button')).toBeNull();
      expect(within(box).getByRole('button', { name: 'Got it' })).toHaveFocus();
      /* The text is made smaller, or the window taller: nothing is left to scroll, and Tab no longer stops there. */
      const of = watched.filter((w) => w.on.includes(words));
      expect(of.length, 'the words\' own box is watched').toBeGreaterThan(0);
      expect(of.some((w) => [...words.children].every((c) => w.on.includes(c))), 'and what it holds, which can grow while a full box keeps its size').toBe(true);
      need = 200;
      act(() => { for (const w of of) w.told(); });
      expect(words).not.toHaveAttribute('tabindex');
      expect(within(box).queryByRole('group')).toBeNull();
      /* The next step's words are measured and watched as the first's were, and the first's are let go. */
      need = 400;
      await userEvent.click(within(box).getByRole('button', { name: 'Got it' }));
      const next = await screen.findByRole('dialog', { name: 'Title of tour-orbs' });
      expect(within(next).getByRole('group', { name: 'Title of tour-orbs' })).toHaveAttribute('tabindex', '0');
      expect(of.every((w) => w.on.length === 0)).toBe(true);
      const later = watched.filter((w) => w.on.includes(next.querySelector('.kb-tips-words')!));
      expect(later.length).toBeGreaterThan(0);
      view.unmount();
      expect(later.every((w) => w.on.length === 0)).toBe(true);
    } finally { more.mockRestore(); room.mockRestore(); vi.unstubAllGlobals(); }
  });

  /** Sizes for the geometry tests: the target's rect, and a dialog of a given height; everything else is empty. */
  function sizes(target: { left: number; top: number; width: number; height: number }, panelHeight = 0) {
    return vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      const r = this.textContent === 'target grid' ? target : this.getAttribute('role') === 'dialog' ? { left: 0, top: 0, width: 580, height: panelHeight } : { left: 0, top: 0, width: 0, height: 0 };
      return { ...r, x: r.left, y: r.top, right: r.left + r.width, bottom: r.top + r.height, toJSON: () => r } as DOMRect;
    });
  }
  const frames = () => act(async () => { await new Promise((r) => requestAnimationFrame(() => r(null))); });

  test('the dim is cut round the ring, and the arrow starts one edge-weight inside the panel on whichever side the panel is', async () => {
    Object.defineProperty(window, 'innerHeight', { value: 768, configurable: true });
    const vw = Math.round(document.documentElement.clientWidth || window.innerWidth);
    const read = async (target: { left: number; top: number; width: number; height: number }) => {
      const fake = signedIn();
      sizes(target, 50);
      open(fake, <Wants tip="grid" />);
      await screen.findByRole('dialog');
      return { dim: document.querySelector<HTMLElement>('.kb-tips-dim')!.getAttribute('style') ?? '', place: document.querySelector('.kb-tips')!.getAttribute('data-kb-tips-place'), arrow: document.querySelector<HTMLElement>('.kb-tips-arrow')!.style.top };
    };
    const below = await read({ left: 100, top: 100, width: 50, height: 30 });
    /* The ring is 6px out on every side: x 94, y 94, 62 by 42. */
    expect(below.dim).toContain(`M0 0H${vw}V768H0Z M94 94H156V136H94Z`);
    expect(below.place).toBe('below');
    expect(below.arrow, 'the panel starts at 94 + 42 + 26 = 162; the arrow one edge-weight (1px) inside its head').toBe('163px');
    cleanup();
    const above = await read({ left: 100, top: 600, width: 50, height: 30 });
    expect(above.place).toBe('above');
    expect(above.arrow, 'the panel stands at 594 - 26 - 50 = 518 and is 50 tall; the arrow one edge-weight inside its foot').toBe('567px');
  });

  test('a target partly off the left edge is cut out only as far as the screen shows', async () => {
    const fake = signedIn();
    sizes({ left: -20, top: 200, width: 50, height: 30 });
    open(fake, <Wants tip="grid" />);
    await screen.findByRole('dialog');
    const ring = document.querySelector<HTMLElement>('.kb-tips-ring')!;
    expect(ring.style.left).toBe('0px');
    expect(ring.style.width, 'from the screen edge to 6px past the target\'s right edge (30)').toBe('36px');
  });

  test('a target near the bottom of a short screen puts the whole panel, buttons and all, inside it', async () => {
    const fake = signedIn();
    Object.defineProperty(window, 'innerHeight', { value: 300, configurable: true });
    sizes({ left: 100, top: 250, width: 50, height: 30 }, 280);
    open(fake, <Wants tip="grid" />);
    const box = await screen.findByRole('dialog');
    const top = parseFloat(box.style.getPropertyValue('--kb-tip-top'));
    expect(top).toBeGreaterThanOrEqual(8);
    expect(top + 280, 'its bottom edge, where Got it and Skip all tips are').toBeLessThanOrEqual(300 - 8);
  });

  test('a scroll storm re-measures the target once a frame, not once an event', async () => {
    const fake = signedIn();
    const spy = sizes({ left: 100, top: 200, width: 50, height: 30 });
    open(fake, <Wants tip="grid" />);
    await screen.findByRole('dialog');
    await frames();
    const targetReads = () => spy.mock.contexts.filter((c) => (c as HTMLElement).textContent === 'target grid').length;
    const before = targetReads();
    act(() => { for (let i = 0; i < 5; i++) fireEvent.scroll(window); });
    expect(targetReads(), 'nothing is read until the frame').toBe(before);
    await frames();
    expect(targetReads()).toBe(before + 1);
  });

  test('the next step replaces the words and keeps focus on its Got it, so a screen reader reads it afresh', async () => {
    const fake = signedIn();
    const step = (n: number) => ({ group: 'tour', step: { n, of: 2 } });
    open(fake, <><Wants tip="tour-plate" options={step(1)} /><Wants tip="tour-orbs" options={step(2)} /></>);
    const one = await screen.findByRole('dialog', { name: 'Title of tour-plate' });
    const oldHeading = within(one).getByRole('heading');
    await userEvent.click(within(one).getByRole('button', { name: 'Got it' }));
    const two = await screen.findByRole('dialog', { name: 'Title of tour-orbs' });
    expect(within(two).getByRole('heading'), 'a new element, not the old one reworded').not.toBe(oldHeading);
    expect(within(two).getByRole('button', { name: 'Got it' })).toHaveFocus();
  });

  test('shows the step "2 of 3" with its pips', async () => {
    const fake = signedIn();
    open(fake, <Wants tip="tour-orbs" options={{ group: 'tour', step: { n: 2, of: 3 } }} />);
    const box = await screen.findByRole('dialog');
    expect(within(box).getByText(/2 of 3/u)).toBeInTheDocument();
  });

  test('draws the persona\'s picture pixelated, and its name', async () => {
    const instance = { ...testInstance, developer: { name: 'Gabe', tagline: 'Made this. Sorry.', avatar: 'gabe' } };
    const fake = buildWorld(undefined, instance);
    fake.signInAs(fake.seed.account('me'));
    open(fake, <Wants tip="grid" />, { instance, avatars: { gabe: '/gabe.png' } });
    const box = await screen.findByRole('dialog');
    expect(box.querySelector('img')).toHaveAttribute('src', '/gabe.png');
    expect(within(box).getByText(/Gabe/u)).toBeInTheDocument();
  });

  test('passes the accessibility check', async () => {
    const fake = signedIn();
    open(fake, <Wants tip="tour-hand" options={{ group: 'tour', step: { n: 3, of: 3 } }} />);
    await screen.findByRole('dialog');
    const layer = document.querySelector('.kb-tips')!;
    const found = await axeViolations(layer);
    expect(found, describeViolations(found)).toEqual([]);
  });
});

describe('the card cues join the tips', () => {
  const art = { color: 'red', ink: 'white', canvas: '', mark: '/mark.svg', credit: 'Test' };
  const cards: CardUi[] = [{ key: 'k1', lasts: () => 'Until it ends', effect: () => 'Does a thing.', summary: 'Does a thing.', art, cue: { words: 'Do the first thing!', gesture: 'tap' } }];
  const instance = { ...testInstance, cards: [{ ...testInstance.cards[0]!, key: 'k1', name: 'Card 1' }] };
  let view: Viewport;
  beforeEach(() => { view = stubViewport(); });
  afterEach(() => { vi.unstubAllGlobals(); });
  function world() {
    const fake = buildWorld(undefined, instance);
    const me = fake.seed.account('me');
    const other = fake.seed.account('other');
    const spritey = fake.seed.character(other, 'Spritey', 'face');
    const { thread } = fake.seed.thread('general', spritey, 'A thread', 'post 1');
    const second = fake.seed.post(thread, spritey, 'post 2');
    fake.clock.advance(60_000);
    fake.seed.card(spritey, second, 'k1', { message: '' });
    fake.signInAs(me);
    return { fake, thread };
  }
  const page = (w: ReturnType<typeof world>, extra?: ReactElement) => open(w.fake, <>{extra}<LoadedThread thread={w.thread} /></>, { path: `/t/${w.thread}`, instance, cards });
  /** The post is in view; the cue shows after its delay (the delay is real time here). */
  const areas = () => view.watched().filter((el) => el.matches('[data-kb-content-area]'));
  const seen = async () => { await waitFor(() => expect(areas()).toHaveLength(1)); view.show(areas()[0]); };
  const words = () => screen.queryByText('Do the first thing!');

  test('a cue shows when no spotlight is wanted', async () => {
    const w = world();
    page(w);
    await seen();
    expect(await screen.findByText('Do the first thing!', {}, { timeout: 4000 })).toBeInTheDocument();
  });

  test('a spotlight comes first: with one wanted, no cue shows on the page', async () => {
    const w = world();
    page(w, <Wants tip="grid" />);
    await screen.findByRole('dialog', { name: 'Title of grid' });
    await screen.findByRole('article', { name: /^Post 2 /u, hidden: true });
    await seen();
    await act(async () => { await new Promise((r) => setTimeout(r, CUE_DELAY_MS + 300)); });
    expect(words()).toBeNull();
  });

  test('a cue shown first leaves a later spotlight for the next load', async () => {
    const w = world();
    function Later() {
      const [on, setOn] = useState(false);
      return <>{on && <Wants tip="grid" />}<button type="button" onClick={() => setOn(true)}>Later</button></>;
    }
    page(w, <Later />);
    await seen();
    await screen.findByText('Do the first thing!', {}, { timeout: 4000 });
    await userEvent.click(screen.getByRole('button', { name: 'Later' }));
    await settle();
    expect(dialog()).toBeNull();
  });

  test('with tips off the cues show nothing', async () => {
    const w = world();
    await w.fake.skipTips();
    page(w);
    await screen.findByRole('article', { name: /^Post 2 /u });
    view.show();
    await act(async () => { await new Promise((r) => setTimeout(r, CUE_DELAY_MS + 300)); });
    expect(words()).toBeNull();
  });

  test('Skip all tips stops the cues as well', async () => {
    const w = world();
    page(w, <Wants tip="grid" />);
    await userEvent.click(await screen.findByRole('button', { name: 'Skip all tips' }));
    await screen.findByRole('article', { name: /^Post 2 /u });
    await seen();
    await act(async () => { await new Promise((r) => setTimeout(r, CUE_DELAY_MS + 300)); });
    expect(words()).toBeNull();
  });
});

describe('no cue before the account\'s tips are known', () => {
  /** Reads whether a cue may show, as the page's marks do. */
  function Probe() {
    const store = useTipsStore();
    const [, tick] = useState(0);
    useEffect(() => store.subscribe(() => tick((n) => n + 1)), [store]);
    return <p data-testid="open">{String(store.cueOpen())}</p>;
  }
  const state = () => screen.getByTestId('open').textContent;

  test('a signed-in page with no boot keeps cues shut until the read lands, and shut after it says off', async () => {
    const fake = signedIn();
    let land: (() => void) | undefined;
    const real = fake.preferences.bind(fake);
    vi.spyOn(fake, 'preferences').mockImplementation(() => new Promise((resolve) => { land = () => resolve(real().then((p) => ({ ...p, tips: 'off' as const }))); }));
    open(fake, <Probe />);
    await settle();
    expect(state()).toBe('false');
    await act(async () => { land!(); await new Promise((r) => setTimeout(r, 10)); });
    expect(state()).toBe('false');
  });

  test('the same read with the tips on opens them', async () => {
    const fake = signedIn();
    let land: (() => void) | undefined;
    const real = fake.preferences.bind(fake);
    vi.spyOn(fake, 'preferences').mockImplementation(() => new Promise((resolve) => { land = () => resolve(real().then((p) => ({ ...p, tips: 'on' as const }))); }));
    open(fake, <Probe />);
    await settle();
    expect(state()).toBe('false');
    await act(async () => { land!(); await new Promise((r) => setTimeout(r, 10)); });
    expect(state()).toBe('true');
  });

  test('a read that fails keeps them shut', async () => {
    const fake = signedIn();
    vi.spyOn(fake, 'preferences').mockRejectedValue(new Error('down'));
    open(fake, <Probe />);
    await settle();
    expect(state()).toBe('false');
  });

  test('a visitor has nothing to wait for', async () => {
    open(buildWorld(), <Probe />);
    await settle();
    expect(state()).toBe('true');
  });
});
