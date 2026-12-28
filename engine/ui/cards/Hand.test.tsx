import { act, cleanup, createEvent, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { useState } from 'react';
import { buildWorld, renderIn, testCutter, testInstance } from '../test-world.tsx';
import { Hand } from './Hand.tsx';
import { SWIPE_REACH, SWIPE_STEP, handOrder, swipeKeyframes, swipePose } from './arc.ts';
import { factsWords } from './facts.ts';
import { faceOf, type CardFace } from './faces.ts';
import type { CardUi } from './types.ts';
import { SIZES } from './template.ts';
import { readFileSync } from 'node:fs';

const face = (key: string, name: string, alignment: 'sweet' | 'salty'): CardFace => ({
  key, name, alignment, tag: alignment === 'sweet' ? 'Sweet' : 'Salty', extra: 0, stack: 1,
  art: { color: 'var(--kb-glass-neon)', ink: 'var(--kb-glass-ink-neon)' }, tagline: '', summary: `${name} in a sentence.`, says: `${name}, in plain words.`, rarity: 'common', play: 'cast', kind: 'Cast',
});
const stick = face('stick', 'Stick Around', 'sweet');
const whoops = face('whoops', 'Whoops!', 'salty');

const hand = (held: readonly { card: string; held: number }[], props: Partial<Parameters<typeof Hand>[0]> = {}) =>
  renderIn(buildWorld(), <div role="region" aria-label="Your hand"><Hand held={held} faces={[stick, whoops]} vendingHref="/vending" onClose={() => {}} {...props} /></div>);

/** The Phone board's layout, as a player's text size of 150% makes it (useBoard.ts). */
const phone = () => document.documentElement.setAttribute('data-kb-text-size', '150');
afterEach(() => document.documentElement.removeAttribute('data-kb-text-size'));

/** Stand the row's layout in jsdom (it has none): cards 66px apart and 104px wide in a row `rowWidth` wide. Returns the restore. */
const stubLayout = (rowWidth: number): (() => void) => {
  const proto = HTMLElement.prototype;
  const saved = ['offsetLeft', 'offsetWidth', 'clientWidth'].map((k) => [k, Object.getOwnPropertyDescriptor(proto, k)] as const);
  Object.defineProperty(proto, 'offsetLeft', { configurable: true, get(this: HTMLElement) { return this.matches('li.kb-hand-card') ? [...this.parentElement!.children].indexOf(this) * 66 : 0; } });
  Object.defineProperty(proto, 'offsetWidth', { configurable: true, get() { return 104; } });
  Object.defineProperty(proto, 'clientWidth', { configurable: true, get(this: HTMLElement) { return this.matches('ul.kb-hand-cards') ? rowWidth : 0; } });
  return () => { for (const [k, d] of saved) { if (d) Object.defineProperty(proto, k, d); else delete (proto as unknown as Record<string, unknown>)[k]; } };
};

describe('the hand on the Main board', () => {
  const five = ['a', 'b', 'c', 'd', 'e'].map((k) => face(k, `Card ${k}`, 'sweet'));
  const holding = [{ card: 'a', held: 1 }, { card: 'b', held: 1 }, { card: 'c', held: 3 }, { card: 'd', held: 1 }, { card: 'e', held: 1 }];
  const arcHand = () => hand(holding, { faces: five });
  const focused = () => document.activeElement?.closest('li')?.getAttribute('data-kb-card');

  test('one card for each kind held, the kind held three times named for how many and showing x3', () => {
    arcHand();
    expect(screen.getAllByRole('button').filter((b) => b.closest('.kb-hand-card'))).toHaveLength(5);
    const three = screen.getByRole('button', { name: 'Card c, Sweet, Cast, common postcard, 3 in hand' });
    expect(three.closest('li')).toHaveTextContent('×3');
    expect(three.closest('li')).toHaveAttribute('data-kb-row');
    /* The side of the middle is the phone's row's: no card says one here. */
    expect(document.querySelectorAll('li.kb-hand-card[data-kb-side]')).toHaveLength(0);
  });

  test('the buttons stand in the order handOrder gives', () => {
    arcHand();
    const order = [...document.querySelectorAll('li.kb-hand-card')].map((li) => li.getAttribute('data-kb-card'));
    expect(order).toEqual(handOrder(holding, five).map((c) => c.face.key));
  });

  test('Right moves to the next card, End to the last, a hand of one type and one flavor has only Find in its strip, and Tab wraps through it both ways', () => {
    arcHand();
    const at = (key: string) => document.querySelector<HTMLElement>(`li[data-kb-card="${key}"] > button`)!;
    at('a').focus();
    fireEvent.keyDown(at('a'), { key: 'ArrowRight' });
    expect(focused()).toBe('b');
    fireEvent.keyDown(at('b'), { key: 'End' });
    expect(focused()).toBe('e');
    fireEvent.keyDown(at('e'), { key: 'ArrowRight' });
    expect(focused()).toBe('e');
    const find = screen.getByRole('button', { name: 'Find a card' });
    expect(within(screen.getByRole('group', { name: 'Filter your hand' })).getAllByRole('button')).toEqual([find]);
    fireEvent.keyDown(at('e'), { key: 'Tab' });
    expect(find).toHaveFocus();
    fireEvent.keyDown(find, { key: 'Tab' });
    expect(focused()).toBe('a');
    fireEvent.keyDown(at('a'), { key: 'Tab', shiftKey: true });
    expect(find).toHaveFocus();
    fireEvent.keyDown(find, { key: 'Tab', shiftKey: true });
    expect(focused()).toBe('e');
    fireEvent.keyDown(at('e'), { key: 'Home' });
    expect(focused()).toBe('a');
    fireEvent.keyDown(at('a'), { key: 'ArrowLeft' });
    expect(focused()).toBe('a');
  });

  test('an arrow key moves focus without preventScroll, so the browser scrolls a far card into view', () => {
    arcHand();
    const focus = vi.spyOn(HTMLElement.prototype, 'focus');
    try {
      const a = document.querySelector<HTMLElement>('li[data-kb-card="a"] > button')!;
      a.focus();
      focus.mockClear();
      fireEvent.keyDown(a, { key: 'ArrowRight' });
      expect(focus).toHaveBeenCalledTimes(1);
      expect(focus.mock.calls[0]![0]?.preventScroll).toBeFalsy();
    } finally { focus.mockRestore(); }
  });

  test('each card\'s button is reachable by Tab, in order', async () => {
    arcHand();
    const buttons = [...document.querySelectorAll<HTMLButtonElement>('li.kb-hand-card > button')];
    expect(buttons.length).toBeGreaterThan(1);
    buttons[0]!.focus();
    for (const b of buttons.slice(1)) {
      await userEvent.tab();
      expect(b).toHaveFocus();
    }
  });
});

describe('the hand on the Phone board', () => {
  const move = (key: string, name: string): CardFace => ({ ...face(key, name, 'sweet'), play: 'cast' });
  const gimmick = (key: string, name: string): CardFace => ({ ...face(key, name, 'salty'), play: 'use' });
  const button = (key: string) => document.querySelector<HTMLButtonElement>(`li[data-kb-card="${key}"] > button`)!;
  const scrollTo = vi.fn();
  beforeEach(() => {
    scrollTo.mockClear();
    (HTMLElement.prototype as { scrollTo?: unknown }).scrollTo = scrollTo;
    phone();
  });
  afterEach(() => { delete (HTMLElement.prototype as { scrollTo?: unknown }).scrollTo; });

  test('the cards\' spacing is one measure: the row carries the step and the card width, and the CSS derives its overlaps from them', () => {
    hand([{ card: 'stick', held: 1 }, { card: 'whoops', held: 1 }]);
    const ul = document.querySelector<HTMLElement>('ul.kb-hand-cards')!;
    expect(ul.style.getPropertyValue('--kb-hand-step')).toBe(`${SWIPE_STEP}px`);
    expect(ul.style.getPropertyValue('--kb-hand-card')).toBe(`${SIZES.phone}px`);
    const css = readFileSync('engine/ui/frame/frame.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    const margin = (selector: string) => new RegExp(`${selector}\\s*\\{[^}]*margin-left:\\s*([^;]+);`).exec(css)?.[1];
    expect(margin("\\.kb-hand-card \\+ \\.kb-hand-card")).toBe('calc(var(--kb-hand-step) - var(--kb-hand-card))');
    expect(margin("\\.kb-hand-card\\[data-kb-group-start\\]")).toBe('calc(var(--kb-hand-step) * 1.5 - var(--kb-hand-card))');
  });

  test('a hand of Whoops! x5 and Stick Around draws two cards, Whoops! saying 5 in hand and showing x5', () => {
    hand([{ card: 'stick', held: 1 }, { card: 'whoops', held: 5 }]);
    expect(document.querySelectorAll('li.kb-hand-card')).toHaveLength(2);
    const five = screen.getByRole('button', { name: 'Whoops!, Salty, Cast, common postcard, 5 in hand' });
    expect(five.closest('li')).toHaveTextContent('×5');
    expect(screen.getByRole('button', { name: 'Stick Around, Sweet, Cast, common postcard' }).closest('li')).not.toHaveTextContent('×');
  });

  test('each card says which side of the middle it stands on, so its count can stand on the side no neighbor covers', async () => {
    const restore = stubLayout(104);
    try {
      const a = move('a', 'Move A');
      const b = move('b', 'Move B');
      const c = move('c', 'Move C');
      hand([{ card: 'a', held: 2 }, { card: 'b', held: 2 }, { card: 'c', held: 2 }], { faces: [a, b, c] });
      const sides = () => [...document.querySelectorAll('li.kb-hand-card')].map((li) => li.getAttribute('data-kb-side'));
      expect(sides()).toEqual([null, 'right', 'right']);
      const ul = document.querySelector<HTMLElement>('ul.kb-hand-cards')!;
      ul.scrollLeft = 66;
      fireEvent.scroll(ul);
      await vi.waitFor(() => expect(document.querySelector('li[data-kb-middle]')).toHaveAttribute('data-kb-card', 'b'));
      expect(sides()).toEqual(['left', null, 'right']);
    } finally { restore(); }
  });

  test('a Gimmick listed first in the faces stands after a Move, and the first of its group is marked', () => {
    const g = gimmick('g', 'Gimmick G');
    const m = move('m', 'Move M');
    hand([{ card: 'g', held: 1 }, { card: 'm', held: 1 }], { faces: [g, m] });
    const lis = [...document.querySelectorAll('li.kb-hand-card')];
    expect(lis.map((li) => li.getAttribute('data-kb-card'))).toEqual(['m', 'g']);
    expect(lis.map((li) => li.hasAttribute('data-kb-group-start'))).toEqual([false, true]);
  });

  test('a click with no pointer (detail 0) on a card that is not the middle calls onPick', () => {
    const onPick = vi.fn();
    hand([{ card: 'stick', held: 1 }, { card: 'whoops', held: 1 }], { onPick });
    expect(document.querySelector('li[data-kb-middle]')).toHaveAttribute('data-kb-card', 'stick');
    fireEvent.click(button('whoops'), { detail: 0 });
    expect(onPick).toHaveBeenCalledWith(whoops);
  });

  test('a pointer click on a card that is not the middle brings it to the middle and calls nothing else', () => {
    const onPick = vi.fn();
    hand([{ card: 'stick', held: 1 }, { card: 'whoops', held: 1 }], { onPick });
    scrollTo.mockClear();
    fireEvent.click(button('whoops'), { detail: 1 });
    expect(onPick).not.toHaveBeenCalled();
    expect(scrollTo).toHaveBeenCalledTimes(1);
    expect(scrollTo.mock.calls[0]![0]).toMatchObject({ behavior: 'smooth' });
  });

  test('the row says it is on its way to a card (data-kb-aiming) from the press that sent it until it lands, so a second press waits for it', () => {
    const restore = stubLayout(104);
    try {
      hand([{ card: 'stick', held: 1 }, { card: 'whoops', held: 1 }], { onPick: vi.fn() });
      const ul = document.querySelector<HTMLElement>('ul.kb-hand-cards')!;
      expect(ul).not.toHaveAttribute('data-kb-aiming');
      fireEvent.click(button('whoops'), { detail: 1 });
      expect(ul).toHaveAttribute('data-kb-aiming');
      /* Part way, the browser has not said the scroll ended: the row is still on its way. */
      ul.scrollLeft = 30;
      fireEvent.scroll(ul);
      expect(ul).toHaveAttribute('data-kb-aiming');
      /* Landed, and the browser says so. */
      ul.scrollLeft = 66;
      fireEvent.scroll(ul);
      fireEvent(ul, new Event('scrollend'));
      expect(ul).not.toHaveAttribute('data-kb-aiming');
    } finally { restore(); }
  });

  test('a row that is already where the press would send it says nothing, and one under Off is never on its way', () => {
    const restore = stubLayout(104);
    try {
      hand([{ card: 'stick', held: 1 }, { card: 'whoops', held: 1 }], { onPick: vi.fn() });
      const ul = document.querySelector<HTMLElement>('ul.kb-hand-cards')!;
      ul.scrollLeft = 66;
      fireEvent.focus(button('whoops'));
      expect(ul).not.toHaveAttribute('data-kb-aiming');
    } finally { restore(); }
    const restoreOff = stubLayout(104);
    try {
      document.body.innerHTML = '';
      hand([{ card: 'stick', held: 1 }, { card: 'whoops', held: 1 }], { onPick: vi.fn(), instant: true });
      fireEvent.click(button('whoops'), { detail: 1 });
      expect(document.querySelector('ul.kb-hand-cards')).not.toHaveAttribute('data-kb-aiming');
    } finally { restoreOff(); }
  });

  describe('data-kb-aiming leaves the row by every way out', () => {
    const two = [{ card: 'stick', held: 1 }, { card: 'whoops', held: 1 }];
    const row = () => document.querySelector<HTMLElement>('ul.kb-hand-cards')!;
    /** A hand whose cards and open state the test changes. */
    const Changing = ({ cards, open }: { cards: readonly { card: string; held: number }[]; open: boolean }) =>
      <div role="region" aria-label="Your hand"><Hand held={cards} faces={[stick, whoops]} vendingHref="/vending" onClose={() => {}} onPick={() => {}} open={open} /></div>;
    type Cards = readonly { card: string; held: number }[];
    /** Renders the hand and returns what changes its cards and whether it is open. */
    const host = (cards: Cards, open: boolean) => {
      let set!: (v: { cards: Cards; open: boolean }) => void;
      const Host = () => { const [v, setV] = useState({ cards, open }); set = setV; return <Changing cards={v.cards} open={v.open} />; };
      renderIn(buildWorld(), <Host />);
      return (v: { cards: Cards; open: boolean }) => act(() => set(v));
    };
    const aimed = () => { fireEvent.click(button('whoops'), { detail: 1 }); expect(row()).toHaveAttribute('data-kb-aiming'); };
    let restore: () => void;
    beforeEach(() => { restore = stubLayout(104); });
    afterEach(() => restore());

    test('a finger on the row takes it', () => {
      hand(two, { onPick: vi.fn() });
      aimed();
      fireEvent.touchStart(row());
      expect(row()).not.toHaveAttribute('data-kb-aiming');
    });

    test('a wheel takes it', () => {
      hand(two, { onPick: vi.fn() });
      aimed();
      fireEvent.wheel(row());
      expect(row()).not.toHaveAttribute('data-kb-aiming');
    });

    test('the sheet closing takes it', () => {
      const change = host(two, true);
      aimed();
      change({ cards: two, open: false });
      expect(row()).not.toHaveAttribute('data-kb-aiming');
    });

    test('an ease replaced by another press is on its way to the new card, and lands there', async () => {
      hand(two, { onPick: vi.fn() });
      aimed();
      row().scrollLeft = 66;
      fireEvent.scroll(row());
      await vi.waitFor(() => expect(document.querySelector('li[data-kb-middle]')).toHaveAttribute('data-kb-card', 'whoops'));
      fireEvent.click(button('stick'), { detail: 1 });
      expect(scrollTo).toHaveBeenLastCalledWith(expect.objectContaining({ left: 0, behavior: 'smooth' }));
      expect(row()).toHaveAttribute('data-kb-aiming');
      row().scrollLeft = 0;
      fireEvent.scroll(row());
      fireEvent(row(), new Event('scrollend'));
      expect(row()).not.toHaveAttribute('data-kb-aiming');
    });

    test('the cards changing while it aims takes it', () => {
      const change = host(two, true);
      aimed();
      /* A count changing is no change of the row's cards. */
      change({ cards: two.map((c) => ({ ...c, held: 3 })), open: true });
      expect(row()).toHaveAttribute('data-kb-aiming');
      change({ cards: [{ card: 'whoops', held: 1 }], open: true });
      expect(row()).not.toHaveAttribute('data-kb-aiming');
    });

    test('a window resize takes it', () => {
      hand(two, { onPick: vi.fn() });
      aimed();
      fireEvent(window, new Event('resize'));
      expect(row()).not.toHaveAttribute('data-kb-aiming');
    });

    test('a card the row cannot reach is aimed at where the row ends, and the word goes when the row lands there', () => {
      const saved = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'scrollWidth');
      Object.defineProperty(HTMLElement.prototype, 'scrollWidth', { configurable: true, get(this: HTMLElement) { return this.matches('ul.kb-hand-cards') ? 120 : 0; } });
      try {
        hand(two, { onPick: vi.fn() });
        aimed();
        expect(scrollTo).toHaveBeenLastCalledWith(expect.objectContaining({ left: 16 }));
        row().scrollLeft = 16;
        fireEvent.scroll(row());
        const sent = scrollTo.mock.calls.length;
        fireEvent(row(), new Event('scrollend'));
        expect(row()).not.toHaveAttribute('data-kb-aiming');
        expect(scrollTo).toHaveBeenCalledTimes(sent);
      } finally { if (saved) Object.defineProperty(HTMLElement.prototype, 'scrollWidth', saved); else delete (HTMLElement.prototype as unknown as Record<string, unknown>).scrollWidth; }
    });

    /** The animation frames under the test's control: the test counts frames, never wall time, so a slow runner cannot change what it sees. */
    const frames = () => {
      let queue = new Map<number, FrameRequestCallback>();
      let id = 0;
      const request = vi.fn((cb: FrameRequestCallback) => { queue.set(++id, cb); return id; });
      vi.stubGlobal('requestAnimationFrame', request);
      vi.stubGlobal('cancelAnimationFrame', (n: number) => { queue.delete(n); });
      return {
        request,
        pending: () => queue.size,
        /** Runs the frames queued now, `n` times; frames they queue wait for the next one. `each` runs after every frame. */
        flush: (n = 1, each?: (i: number) => void) => { for (let i = 0; i < n; i++) { const run = queue; queue = new Map(); act(() => { for (const cb of run.values()) cb(0); }); each?.(i); } },
      };
    };
    afterEach(() => vi.unstubAllGlobals());
    /** The frames the row may stand still for before it stops saying it is on its way (AIM_IDLE_FRAMES in Hand.tsx). */
    const IDLE = 20;

    test('an ease that is cut off with no movement, and so no scroll event, stops saying it is on its way', () => {
      const f = frames();
      hand(two, { onPick: vi.fn() });
      aimed();
      f.flush(IDLE - 1);
      expect(row()).toHaveAttribute('data-kb-aiming');
      f.flush(1);
      expect(row()).not.toHaveAttribute('data-kb-aiming');
      expect(f.pending()).toBe(0);
    });

    test('the watch alone lands the aim: a row at its target with no scroll or scrollend event loses the word at the next frame', () => {
      const f = frames();
      hand(two, { onPick: vi.fn() });
      aimed();
      row().scrollLeft = 66;
      f.flush(1);
      expect(row()).not.toHaveAttribute('data-kb-aiming');
    });

    test('an ease that keeps moving is not cleared by the idle rule', () => {
      const f = frames();
      hand(two, { onPick: vi.fn() });
      aimed();
      /* Well past the idle limit, a pixel a frame, short of the target at 66. */
      f.flush(IDLE * 2, (i) => { row().scrollLeft = i + 1; });
      expect(row()).toHaveAttribute('data-kb-aiming');
      /* Then it stands still: the first frame sees the last move, and the rule counts IDLE still frames after it. */
      f.flush(IDLE);
      expect(row()).toHaveAttribute('data-kb-aiming');
      f.flush(1);
      expect(row()).not.toHaveAttribute('data-kb-aiming');
    });

    test('the frame watch is cancelled when the hand unmounts, and schedules nothing after', () => {
      const f = frames();
      const { unmount } = hand(two, { onPick: vi.fn() });
      aimed();
      expect(f.pending()).toBeGreaterThan(0);
      unmount();
      expect(f.pending()).toBe(0);
      const asked = f.request.mock.calls.length;
      f.flush(IDLE);
      expect(f.request).toHaveBeenCalledTimes(asked);
    });

    test('a real pointer press (press, focus, click) on a row already at its target never says it is on its way', () => {
      hand(two, { onPick: vi.fn() });
      row().scrollLeft = 66;
      fireEvent.pointerDown(button('whoops'));
      fireEvent.focus(button('whoops'));
      fireEvent.click(button('whoops'), { detail: 1 });
      expect(row()).not.toHaveAttribute('data-kb-aiming');
    });
  });

  test('a pointer click on the middle card calls onPick', () => {
    const onPick = vi.fn();
    hand([{ card: 'stick', held: 1 }, { card: 'whoops', held: 1 }], { onPick });
    fireEvent.click(button('stick'), { detail: 1 });
    expect(onPick).toHaveBeenCalledWith(stick);
  });

  test('a press that began on a side card does not arm it, though the press made it the middle before the click', async () => {
    const restore = stubLayout(104);
    try {
      const onPick = vi.fn();
      hand([{ card: 'stick', held: 1 }, { card: 'whoops', held: 1 }], { onPick });
      const ul = document.querySelector<HTMLElement>('ul.kb-hand-cards')!;
      fireEvent.pointerDown(button('whoops'));
      ul.scrollLeft = 66;
      fireEvent.scroll(ul);
      await vi.waitFor(() => expect(document.querySelector('li[data-kb-middle]')).toHaveAttribute('data-kb-card', 'whoops'));
      fireEvent.click(button('whoops'), { detail: 1 });
      expect(onPick).not.toHaveBeenCalled();
      /* A press that began on the middle card still acts. */
      fireEvent.pointerDown(button('whoops'));
      fireEvent.click(button('whoops'), { detail: 1 });
      expect(onPick).toHaveBeenCalledWith(whoops);
    } finally { restore(); }
  });

  test('a tap keeps its press through pointerleave: a touch pointer leaves the card when the finger lifts, before the click, and the side card is still not armed', async () => {
    const restore = stubLayout(104);
    try {
      const onPick = vi.fn();
      hand([{ card: 'stick', held: 1 }, { card: 'whoops', held: 1 }], { onPick });
      const ul = document.querySelector<HTMLElement>('ul.kb-hand-cards')!;
      fireEvent.pointerDown(button('whoops'));
      fireEvent.pointerUp(button('whoops'));
      fireEvent.pointerLeave(button('whoops'));
      ul.scrollLeft = 66;
      fireEvent.scroll(ul);
      await vi.waitFor(() => expect(document.querySelector('li[data-kb-middle]')).toHaveAttribute('data-kb-card', 'whoops'));
      fireEvent.click(button('whoops'), { detail: 1 });
      expect(onPick).not.toHaveBeenCalled();
    } finally { restore(); }
  });

  test('a press that is canceled leaves nothing behind: a later click with detail 1 and no pointerdown is judged by the current middle', async () => {
    const restore = stubLayout(104);
    try {
      const onPick = vi.fn();
      hand([{ card: 'stick', held: 1 }, { card: 'whoops', held: 1 }], { onPick });
      const ul = document.querySelector<HTMLElement>('ul.kb-hand-cards')!;
      fireEvent.pointerDown(button('whoops'));
      fireEvent.pointerCancel(button('whoops'));
      ul.scrollLeft = 66;
      fireEvent.scroll(ul);
      await vi.waitFor(() => expect(document.querySelector('li[data-kb-middle]')).toHaveAttribute('data-kb-card', 'whoops'));
      fireEvent.click(button('whoops'), { detail: 1 });
      expect(onPick).toHaveBeenCalledWith(whoops);
    } finally { restore(); }
  });

  test('mounted closed nothing is centered; on open the opening card is centered at once and is the middle; a change of cards or of the opening while open centers nothing; a close and reopen centers the then-current opening', () => {
    const restore = stubLayout(104);
    scrollTo.mockImplementation(function (this: HTMLElement, o: { left: number }) { this.scrollLeft = o.left; });
    try {
      type S = { open: boolean; held: readonly { card: string; held: number }[]; opening: string | null };
      let set: (n: (s: S) => S) => void = () => {};
      const two = [{ card: 'stick', held: 1 }, { card: 'whoops', held: 1 }];
      const Harness = () => {
        const [s, setS] = useState<S>({ open: false, held: two, opening: null });
        set = setS;
        return <Hand held={s.held} faces={[stick, whoops, face('extra', 'Extra', 'sweet')]} vendingHref="/vending" onClose={() => {}} open={s.open} opening={s.opening} />;
      };
      renderIn(buildWorld(), <Harness />);
      const ul = () => document.querySelector<HTMLElement>('ul.kb-hand-cards')!;
      const middleKey = () => document.querySelector('li[data-kb-middle]')?.getAttribute('data-kb-card');
      const instantCalls = () => scrollTo.mock.calls.filter(([a]) => a.behavior === 'instant');
      /* Closed: the sheet is hidden, so nothing can be measured or centered, and no pose is written. */
      act(() => set((s) => ({ ...s, opening: 'whoops' })));
      expect(scrollTo).not.toHaveBeenCalled();
      expect(ul().querySelector('[style*="--kb-swipe-y"]')).toBeNull();
      /* Open: the opening read now, centered instantly, and the middle is right. */
      act(() => set((s) => ({ ...s, open: true })));
      expect(instantCalls()).toHaveLength(1);
      expect(scrollTo).toHaveBeenCalledTimes(1);
      expect(scrollTo.mock.calls[0]![0].left).toBe(66);
      expect(middleKey()).toBe('whoops');
      expect(ul().querySelector('li[data-kb-card="stick"]')!.getAttribute('style')).toContain('--kb-swipe-y');
      /* Open: a change of cards, or of the opening, does not center again. */
      scrollTo.mockClear();
      act(() => set((s) => ({ ...s, held: [...two, { card: 'extra', held: 1 }] })));
      act(() => set((s) => ({ ...s, opening: null })));
      expect(scrollTo).not.toHaveBeenCalled();
      /* Closed and open again: the opening of that moment. */
      act(() => set((s) => ({ ...s, open: false })));
      act(() => set((s) => ({ ...s, opening: 'extra' })));
      expect(scrollTo).not.toHaveBeenCalled();
      act(() => set((s) => ({ ...s, open: true })));
      const at = [...ul().children].findIndex((li) => li.getAttribute('data-kb-card') === 'extra');
      expect(instantCalls()).toHaveLength(1);
      expect(scrollTo.mock.calls[0]![0].left).toBe(at * 66);
      expect(middleKey()).toBe('extra');
    } finally { scrollTo.mockReset(); restore(); }
  });

  test('under Off the card comes to the middle at once', () => {
    hand([{ card: 'stick', held: 1 }, { card: 'whoops', held: 1 }], { instant: true });
    scrollTo.mockClear();
    fireEvent.click(button('whoops'), { detail: 1 });
    expect(scrollTo.mock.calls[0]![0]).toMatchObject({ behavior: 'instant' });
  });

  test('the line names the middle card, and says the armed sentence when the middle card is armed', () => {
    const { unmount } = hand([{ card: 'stick', held: 1 }, { card: 'whoops', held: 1 }], { armed: 'whoops', onPick: () => {} });
    // The armed card is not the middle: the line speaks of the middle card.
    expect(document.querySelector('.kb-hand-says')).toHaveTextContent('Stick Around. Stick Around in a sentence.');
    unmount();
    hand([{ card: 'stick', held: 1 }, { card: 'whoops', held: 1 }], { armed: 'stick', onPick: () => {} });
    expect(document.querySelector('.kb-hand-says')).toHaveTextContent('Stick Around is armed. Every post it can land on now shows a dashed + mark');
  });

  test('a card that takes focus is brought to the middle', () => {
    hand([{ card: 'stick', held: 1 }, { card: 'whoops', held: 1 }]);
    scrollTo.mockClear();
    button('whoops').focus();
    expect(scrollTo).toHaveBeenCalledTimes(1);
  });

  test('the pose is written for the cards in view and two steps beyond, and a card that leaves them gets the edge pose', async () => {
    const restore = stubLayout(390);
    try {
      const many = Array.from({ length: 100 }, (_, i) => face(`k${i}`, `Card ${i}`, 'sweet'));
      hand(many.map((f) => ({ card: f.key, held: 1 })), { faces: many });
      const ul = document.querySelector<HTMLElement>('ul.kb-hand-cards')!;
      const y = (i: number) => ul.children[i]!.getAttribute('style')?.match(/--kb-swipe-y: ([^;]+)/)?.[1];
      const x = (i: number) => ul.children[i]!.getAttribute('style')?.match(/--kb-swipe-x: ([^;]+)/)?.[1];
      expect(y(60)).toBe('40px');
      expect(x(60)).toBe('40px');
      expect(ul.children[2]).toHaveAttribute('data-kb-middle');
      expect(y(2)).not.toBe('40px');
      /* The row is 390 wide at scrollLeft 0, so its middle is at 195, and card 2's center at 2 x 66 + 52. */
      expect(x(2)).toBe(`${swipePose((2 * 66 + 52 - 195) / 66).x}px`);
      ul.scrollLeft = 66 * 50;
      fireEvent.scroll(ul);
      await vi.waitFor(() => expect(ul.children[52]).toHaveAttribute('data-kb-middle'));
      expect(y(2)).toBe('40px');
      expect(ul.children[2]!.getAttribute('style')).toContain('--kb-swipe-turn: -18deg');
      expect(y(52)).not.toBe('40px');
    } finally { restore(); }
  });

  describe('where the browser has view timelines', () => {
    /* A view timeline and an animation, as far as the Hand uses them: what each was made with, and whether it was canceled. */
    const made: { subject: Element; axis: string; inset: string }[] = [];
    const animations: { el: Element; frames: unknown; options: { timeline: unknown; fill: string }; cancel: ReturnType<typeof vi.fn> }[] = [];
    beforeEach(() => {
      made.length = 0;
      animations.length = 0;
      (globalThis as { ViewTimeline?: unknown }).ViewTimeline = class { constructor(o: { subject: Element; axis: string; inset: string }) { made.push(o); Object.assign(this, o); } };
      (Element.prototype as { animate?: unknown }).animate = function (this: Element, frames: unknown, options: { timeline: unknown; fill: string }) {
        const a = { el: this, frames, options, cancel: vi.fn() };
        animations.push(a);
        return a;
      };
    });
    afterEach(() => {
      delete (globalThis as { ViewTimeline?: unknown }).ViewTimeline;
      delete (Element.prototype as { animate?: unknown }).animate;
    });

    test('each card\'s pose is an animation on a view timeline of the row, and nothing is written as the row scrolls', async () => {
      const restore = stubLayout(104);
      try {
        hand([{ card: 'stick', held: 1 }, { card: 'whoops', held: 1 }]);
        const lis = [...document.querySelectorAll<HTMLElement>('li.kb-hand-card')];
        /* Elements are compared by identity: a deep compare of two DOM nodes walks the document. */
        expect(animations).toHaveLength(lis.length);
        expect(animations.every((a, i) => a.el === lis[i])).toBe(true);
        for (const a of animations) {
          expect(a.frames).toEqual(swipeKeyframes());
          expect(a.options.fill).toBe('both');
          /* The timeline runs from the card SWIPE_REACH steps right of the row's middle to as far left of it, at any width of the row. */
          const { subject, axis, inset } = a.options.timeline as { subject: Element; axis: string; inset: string };
          expect(subject === a.el).toBe(true);
          expect({ axis, inset }).toEqual({ axis: 'inline', inset: `calc(50% - ${SWIPE_REACH * SWIPE_STEP - 52}px)` });
        }
        expect(document.querySelector('[style*="--kb-swipe"]')).toBeNull();
        const ul = document.querySelector<HTMLElement>('ul.kb-hand-cards')!;
        ul.scrollLeft = 66;
        fireEvent.scroll(ul);
        await vi.waitFor(() => expect(document.querySelector('li[data-kb-middle]')).toHaveAttribute('data-kb-card', 'whoops'));
        expect(document.querySelector('[style*="--kb-swipe"]')).toBeNull();
        expect(animations).toHaveLength(2);
      } finally { restore(); }
    });

    test('the animations end when the sheet closes and when the hand goes', () => {
      const restore = stubLayout(104);
      try {
        let set: (open: boolean) => void = () => {};
        const Harness = () => {
          const [open, setOpen] = useState(true);
          set = setOpen;
          return <Hand held={[{ card: 'stick', held: 1 }, { card: 'whoops', held: 1 }]} faces={[stick, whoops]} vendingHref="/vending" onClose={() => {}} open={open} />;
        };
        const { unmount } = renderIn(buildWorld(), <Harness />);
        expect(animations).toHaveLength(2);
        act(() => set(false));
        expect(animations.every((a) => a.cancel.mock.calls.length === 1)).toBe(true);
        act(() => set(true));
        expect(animations).toHaveLength(4);
        unmount();
        expect(animations.slice(2).every((a) => a.cancel.mock.calls.length === 1)).toBe(true);
      } finally { restore(); }
    });

    test('a browser that refuses the timeline gets the pose written frame by frame', () => {
      (globalThis as { ViewTimeline?: unknown }).ViewTimeline = class { constructor() { throw new TypeError('inset'); } };
      const restore = stubLayout(104);
      try {
        hand([{ card: 'stick', held: 1 }, { card: 'whoops', held: 1 }]);
        expect(animations).toHaveLength(0);
        expect(document.querySelector('li[data-kb-card="whoops"]')!.getAttribute('style')).toContain('--kb-swipe-x: 40px');
      } finally { restore(); }
    });
  });

  /*
   * The row has no CSS snap, which on iOS slows every swipe to a crawl (WebKit decelerates a scroller with snap points at
   * UIKit's fast rate): the Hand brings the nearest card to the middle once a swipe has come to rest. The stub's row is one card
   * wide, so card i stands in the middle at a scrollLeft of 66 i.
   */
  describe('the row comes to rest on a card', () => {
    const ul = () => document.querySelector<HTMLElement>('ul.kb-hand-cards')!;
    const three = [{ card: 'a', held: 1 }, { card: 'b', held: 1 }, { card: 'c', held: 1 }];
    const faces = [move('a', 'Move A'), move('b', 'Move B'), move('c', 'Move C')];
    const scrollAt = (left: number) => { ul().scrollLeft = left; fireEvent.scroll(ul()); };
    let restore = () => {};
    beforeEach(() => { restore = stubLayout(104); });
    afterEach(() => restore());

    test('a scroll that stops between cards eases the nearest one to the middle', async () => {
      hand(three, { faces });
      scrollTo.mockClear();
      scrollAt(110);
      await vi.waitFor(() => expect(scrollTo).toHaveBeenCalledWith({ left: 132, behavior: 'smooth' }));
      expect(scrollTo).toHaveBeenCalledTimes(1);
    });

    test('the end of a scroll, where the browser says so, settles at once', () => {
      hand(three, { faces });
      scrollTo.mockClear();
      ul().scrollLeft = 50;
      fireEvent(ul(), new Event('scrollend'));
      expect(scrollTo).toHaveBeenCalledWith({ left: 66, behavior: 'smooth' });
    });

    test('nothing settles while a finger is on the row; lifting it settles', async () => {
      hand(three, { faces });
      scrollTo.mockClear();
      fireEvent.touchStart(ul());
      scrollAt(90);
      fireEvent(ul(), new Event('scrollend'));
      await new Promise((r) => setTimeout(r, 300));
      expect(scrollTo).not.toHaveBeenCalled();
      fireEvent.touchEnd(ul());
      await vi.waitFor(() => expect(scrollTo).toHaveBeenCalledWith({ left: 66, behavior: 'smooth' }));
    });

    test('a row already at rest on a card is left where it is', async () => {
      hand(three, { faces });
      scrollTo.mockClear();
      scrollAt(66);
      fireEvent(ul(), new Event('scrollend'));
      await new Promise((r) => setTimeout(r, 300));
      expect(scrollTo).not.toHaveBeenCalled();
    });

    test('under Off it is there at once', () => {
      hand(three, { faces, instant: true });
      scrollTo.mockClear();
      ul().scrollLeft = 100;
      fireEvent(ul(), new Event('scrollend'));
      expect(scrollTo).toHaveBeenCalledWith({ left: 132, behavior: 'instant' });
    });

    test('a card on its way to the middle (a tap brought it) is not turned back for a nearer one; a touch frees the row again', () => {
      hand(three, { faces });
      scrollTo.mockClear();
      fireEvent.click(button('c'), { detail: 1 });
      expect(scrollTo).toHaveBeenLastCalledWith({ left: 132, behavior: 'smooth' });
      ul().scrollLeft = 20;
      fireEvent(ul(), new Event('scrollend'));
      expect(scrollTo).toHaveBeenLastCalledWith({ left: 132, behavior: 'smooth' });
      fireEvent.touchStart(ul());
      fireEvent.touchEnd(ul());
      fireEvent(ul(), new Event('scrollend'));
      expect(scrollTo).toHaveBeenLastCalledWith({ left: 0, behavior: 'smooth' });
    });

    /* A finger on the row at a time (ms) and a place, and the row where that leaves it: the touch's own time, as a browser stamps it. */
    const touch = (kind: 'touchStart' | 'touchMove' | 'touchEnd', t: number, x: number, left: number) => {
      ul().scrollLeft = left;
      const point = [{ clientX: x, clientY: 400 }];
      const e = createEvent[kind](ul(), kind === 'touchEnd' ? { touches: [], changedTouches: point } : { touches: point, changedTouches: point });
      Object.defineProperty(e, 'timeStamp', { value: t });
      fireEvent(ul(), e);
      if (kind !== 'touchStart') fireEvent.scroll(ul());
    };

    test('a quick flick the row is carried less than half a step by goes on to the next card the way it went, not back', () => {
      hand(three, { faces });
      scrollTo.mockClear();
      touch('touchStart', 1000, 300, 0);
      touch('touchMove', 1016, 280, 20);
      touch('touchEnd', 1024, 275, 25);
      fireEvent(ul(), new Event('scrollend'));
      expect(scrollTo).toHaveBeenLastCalledWith({ left: 66, behavior: 'smooth' });
    });

    test('a quick flick back toward the start goes back a card, however near the card it left', () => {
      hand(three, { faces });
      act(() => { touch('touchStart', 0, 0, 66); touch('touchEnd', 1, 0, 66); });
      fireEvent(ul(), new Event('scrollend'));
      scrollTo.mockClear();
      touch('touchStart', 1000, 200, 66);
      touch('touchMove', 1010, 215, 51);
      touch('touchEnd', 1020, 230, 46);
      fireEvent(ul(), new Event('scrollend'));
      expect(scrollTo).toHaveBeenLastCalledWith({ left: 0, behavior: 'smooth' });
    });

    test('a slow drag let go short of half a step goes back to the card it left', () => {
      hand(three, { faces });
      scrollTo.mockClear();
      touch('touchStart', 1000, 300, 0);
      touch('touchMove', 1200, 290, 10);
      touch('touchEnd', 1400, 275, 25);
      fireEvent(ul(), new Event('scrollend'));
      expect(scrollTo).toHaveBeenLastCalledWith({ left: 0, behavior: 'smooth' });
    });

    test('a flick the row did not follow (a drag the sheet took) moves no card', () => {
      hand(three, { faces });
      scrollTo.mockClear();
      touch('touchStart', 1000, 300, 0);
      touch('touchMove', 1016, 280, 0);
      touch('touchEnd', 1024, 270, 0);
      fireEvent(ul(), new Event('scrollend'));
      expect(scrollTo).not.toHaveBeenCalled();
    });

    test('a flick is spent on the rest it chose: a later scroll with no finger settles on the nearest card', () => {
      hand(three, { faces });
      touch('touchStart', 1000, 300, 0);
      touch('touchEnd', 1010, 270, 20);
      fireEvent(ul(), new Event('scrollend'));
      ul().scrollLeft = 66;
      fireEvent(ul(), new Event('scrollend'));
      scrollTo.mockClear();
      ul().scrollLeft = 80;
      fireEvent(ul(), new Event('scrollend'));
      expect(scrollTo).toHaveBeenLastCalledWith({ left: 66, behavior: 'smooth' });
    });
  });

  test('an arrow key moves focus with preventScroll, since the row centers the card itself', () => {
    hand([{ card: 'stick', held: 1 }, { card: 'whoops', held: 1 }]);
    const focus = vi.spyOn(HTMLElement.prototype, 'focus');
    try {
      button('stick').focus();
      focus.mockClear();
      fireEvent.keyDown(button('stick'), { key: 'ArrowRight' });
      expect(focus.mock.calls[0]![0]).toMatchObject({ preventScroll: true });
    } finally { focus.mockRestore(); }
  });

  test('Right and Left move focus to the neighbor and stop at the ends; Tab is left to the dialog', () => {
    hand([{ card: 'stick', held: 1 }, { card: 'whoops', held: 1 }]);
    button('stick').focus();
    fireEvent.keyDown(button('stick'), { key: 'ArrowRight' });
    expect(button('whoops')).toHaveFocus();
    fireEvent.keyDown(button('whoops'), { key: 'ArrowRight' });
    expect(button('whoops')).toHaveFocus();
    expect(fireEvent.keyDown(button('whoops'), { key: 'Tab' })).toBe(true);
    fireEvent.keyDown(button('whoops'), { key: 'Home' });
    expect(button('stick')).toHaveFocus();
  });
});

describe('the hand', () => {
  test('a card whose face has real facts is described by the facts\' passage, once, and by nothing else', () => {
    const ui: CardUi = { key: 'cutter', art: { color: 'var(--kb-glass-neon)', ink: 'var(--kb-glass-ink-neon)', canvas: '', mark: '', credit: 'Test' }, summary: 'Cuts in line.', lasts: () => 'Until it ends', effect: () => 'Cuts the reply in line.' };
    const real = faceOf(testCutter, ui, testInstance.settings);
    expect(real.facts).toBeDefined();
    hand([{ card: 'cutter', held: 1 }], { faces: [real] });
    const button = screen.getByRole('button', { name: /^Cutter, / });
    expect(button).toHaveAccessibleDescription(factsWords(real.facts!));
    expect(factsWords(real.facts!)).toContain('Effect: Cuts the reply in line.');
    const passages = [...button.closest('li')!.querySelectorAll('.kb-visually-hidden')].filter((e) => e.textContent === factsWords(real.facts!));
    expect(passages).toHaveLength(1);
  });

  test('each kind is a button by the card\'s name and alignment, with its rules in plain words as its description', () => {
    hand([{ card: 'stick', held: 1 }, { card: 'whoops', held: 2 }]);
    expect(screen.getByRole('button', { name: 'Stick Around, Sweet, Cast, common postcard' })).toHaveAccessibleDescription('Stick Around, in plain words.');
    expect(screen.getByRole('button', { name: 'Whoops!, Salty, Cast, common postcard, 2 in hand' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Hand · 3' })).toBeInTheDocument();
  });

  test('pressing a card shows what it does in the sheet\'s line, and the Vending Machine is a link', () => {
    hand([{ card: 'stick', held: 1 }, { card: 'whoops', held: 1 }]);
    expect(screen.getByText('Stick Around.', { selector: 'b' }).closest('p')).toHaveTextContent('Stick Around in a sentence.');
    fireEvent.click(screen.getByRole('button', { name: 'Whoops!, Salty, Cast, common postcard' }));
    expect(screen.getByText('Whoops!.', { selector: 'b' }).closest('p')).toHaveTextContent('Whoops! in a sentence.');
    expect(screen.getByRole('link', { name: 'Vending Machine' })).toHaveAttribute('href', '/vending');
  });

  test('an armed card says so in its name and in the line, and pressing a card is the caller\'s to answer', () => {
    const onPick = vi.fn();
    hand([{ card: 'stick', held: 1 }, { card: 'whoops', held: 1 }], { armed: 'whoops', onPick });
    const armed = screen.getByRole('button', { name: 'Whoops!, Salty, Cast, common postcard, armed: pick a post' });
    expect(armed).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Stick Around, Sweet, Cast, common postcard' })).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByText('+ mark').closest('p')).toHaveTextContent('Whoops! is armed. Every post it can land on now shows a dashed + mark beside its date, named Play Whoops! on that post. Press it to play Whoops! there.');
    fireEvent.click(armed);
    expect(onPick).toHaveBeenCalledWith(whoops);
  });

  test('the armed card carries its floating tag, and no other card does', () => {
    hand([{ card: 'stick', held: 1 }, { card: 'whoops', held: 1 }], { armed: 'whoops', onPick: () => {} });
    expect(screen.getAllByText('Armed · pick a post')).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Whoops!, Salty, Cast, common postcard, armed: pick a post' }).closest('li')).toHaveTextContent('Armed · pick a post');
  });

  test('an empty hand says so and where cards are bought, and Close is named for what it does', () => {
    const onClose = vi.fn();
    hand([], { onClose });
    expect(screen.getByText('No postcards in your hand. The Vending Machine sells them.')).toBeInTheDocument();
    fireEvent.click(within(screen.getByRole('region', { name: 'Your hand' })).getByRole('button', { name: 'Close the hand' }));
    expect(onClose).toHaveBeenCalled();
  });

  test('Close is a GlassButton and the empty hand\'s line stands on a solid Pane (the glass screens plan, Task 8)', () => {
    hand([], {});
    expect(screen.getByRole('button', { name: 'Close the hand' })).toHaveClass('kb-glass-button', 'kb-hand-close');
    const line = screen.getByText('No postcards in your hand. The Vending Machine sells them.');
    expect(line).toHaveClass('kb-glass-pane', 'kb-hand-empty');
    expect(line).toHaveAttribute('data-kb-solid');
    expect(line).toHaveAttribute('data-kb-cut', 'none');
  });
});

describe('a postcard button\'s name (Label in Name)', () => {
  test('holds the words the card shows, in order, tagline included on the fan', () => {
    const line = { ...stick, tagline: 'Hold a reader on a post.' };
    hand([{ card: 'stick', held: 1 }], { faces: [line, whoops] });
    const button = screen.getByRole('button', { name: /^Stick Around/ });
    const shown = (button.textContent ?? '').replace(/\s+/g, ' ').trim();
    expect(shown).toBe('Stick Around Sweet Cast Hold a reader on a post.');
    expect(button.getAttribute('aria-label')!.replace(/[^\w ]/g, ' ').replace(/\s+/g, ' ')).toContain(shown.replace(/[^\w ]/g, ' ').replace(/\s+/g, ' '));
  });
});

describe('the closed hand decodes its art ahead', () => {
  const pic = (key: string, canvas: string): CardFace => { const f = face(key, `Card ${key}`, 'sweet'); return { ...f, art: { ...f.art, canvas } }; };
  const faces = [pic('a', 'a.webp'), pic('b', 'b.webp'), pic('c', 'c.webp')];
  const two = [{ card: 'a', held: 1 }, { card: 'b', held: 1 }];
  const three = [...two, { card: 'c', held: 1 }];
  const closed = (props: Partial<Parameters<typeof Hand>[0]> = {}) => <Hand held={two} faces={faces} vendingHref="/vending" onClose={() => {}} open={false} {...props} />;
  const imgs = () => [...document.querySelectorAll<HTMLImageElement>('img.kb-postcard-art')];
  const imgOf = (key: string) => document.querySelector<HTMLImageElement>(`li[data-kb-card="${key}"] img.kb-postcard-art`)!;

  /* Every address a decode was asked for, and the idle callbacks asked for and not yet run or canceled (jsdom has neither API). */
  let decodes: string[] = [];
  let idle = new Map<number, () => void>();
  let nextId = 0;
  const requestIdle = vi.fn((cb: () => void) => { idle.set(++nextId, cb); return nextId; });
  const cancelIdle = vi.fn((id: number) => { idle.delete(id); });
  const settle = () => act(async () => { for (let i = 0; i < 10; i++) await Promise.resolve(); });
  const runIdle = async () => {
    const waiting = [...idle.values()];
    idle.clear();
    await act(async () => { for (const cb of waiting) cb(); });
    await settle();
  };
  const proto = HTMLImageElement.prototype as unknown as { decode?: unknown };
  let saved: PropertyDescriptor | undefined;
  beforeEach(() => {
    decodes = [];
    idle = new Map();
    requestIdle.mockClear();
    cancelIdle.mockClear();
    saved = Object.getOwnPropertyDescriptor(proto, 'decode');
    Object.defineProperty(proto, 'decode', { configurable: true, writable: true, value(this: HTMLImageElement) { decodes.push(this.currentSrc || this.src); return Promise.resolve(); } });
    vi.stubGlobal('requestIdleCallback', requestIdle);
    vi.stubGlobal('cancelIdleCallback', cancelIdle);
  });
  afterEach(() => {
    if (saved) Object.defineProperty(proto, 'decode', saved); else delete proto.decode;
    vi.unstubAllGlobals();
    /* The spies go first: one on a fake timer would put the fake back over the real one. */
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  /** A closed hand whose `open` and `held` the test can set. */
  const host = (first = false) => {
    let setOpen: (open: boolean) => void = () => {};
    let setHeld: (held: typeof three) => void = () => {};
    const Host = () => {
      const [open, set] = useState(first);
      const [held, hold] = useState(two);
      setOpen = set;
      setHeld = hold;
      return closed({ open, held });
    };
    const view = renderIn(buildWorld(), <Host />);
    const open = async (v: boolean) => { await act(async () => { setOpen(v); }); await settle(); };
    const hold = async (h: typeof three) => { await act(async () => { setHeld(h); }); await settle(); };
    return { ...view, open, hold };
  };
  const switchBoard = async (to: 'phone' | 'main') => {
    await act(async () => { if (to === 'phone') phone(); else document.documentElement.removeAttribute('data-kb-text-size'); });
    await settle();
  };

  test('opening before the callback runs cancels it, and nothing is decoded', async () => {
    const view = host();
    await settle();
    await view.open(true);
    expect(cancelIdle).toHaveBeenCalledWith(requestIdle.mock.results.at(-1)?.value);
    await runIdle();
    expect(decodes).toEqual([]);
  });

  test.each(['unmount', 'open'] as const)('the timer that stands in for the idle callback is cleared on %s', async (how) => {
    vi.stubGlobal('requestIdleCallback', undefined);
    vi.stubGlobal('cancelIdleCallback', undefined);
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const set = vi.spyOn(globalThis, 'setTimeout');
    const clear = vi.spyOn(globalThis, 'clearTimeout');
    const view = host();
    const ids = set.mock.calls.flatMap((c, i) => (c[1] === 200 ? [set.mock.results[i]!.value as unknown] : []));
    expect(ids).toHaveLength(1);
    if (how === 'unmount') view.unmount(); else await view.open(true);
    expect(clear).toHaveBeenCalledWith(ids[0]);
    await act(async () => { vi.advanceTimersByTime(1000); });
    expect(decodes).toEqual([]);
  });

  test('two images with the same address are decoded once', async () => {
    renderIn(buildWorld(), closed({ faces: [pic('a', 'same.webp'), pic('b', 'same.webp')] }));
    await runIdle();
    expect(imgs()).toHaveLength(2);
    expect(decodes).toEqual([imgs()[0]!.src]);
  });

  test('closing a hand that mounted open schedules the callback, which decodes', async () => {
    const view = host(true);
    await settle();
    expect(requestIdle).not.toHaveBeenCalled();
    await view.open(false);
    expect(requestIdle).toHaveBeenCalledTimes(1);
    await runIdle();
    expect(decodes).toHaveLength(2);
  });

  test('a switch between the boards while closed schedules again, each way', async () => {
    renderIn(buildWorld(), closed());
    await runIdle();
    const before = requestIdle.mock.calls.length;
    await switchBoard('phone');
    expect(requestIdle.mock.calls.length).toBe(before + 1);
    await switchBoard('main');
    expect(requestIdle.mock.calls.length).toBe(before + 2);
  });

  test('an image with no decode method is passed over, and the callback throws nothing', () => {
    delete proto.decode;
    renderIn(buildWorld(), closed());
    expect(requestIdle).toHaveBeenCalledTimes(1);
    expect(() => requestIdle.mock.calls[0]![0]()).not.toThrow();
  });

  test('the address is currentSrc where there is one: a copy the browser newly chose is decoded, though src is the same', async () => {
    renderIn(buildWorld(), closed());
    const a = imgOf('a');
    let chosen = 'a-200.webp';
    Object.defineProperty(a, 'currentSrc', { configurable: true, get: () => chosen });
    await runIdle();
    expect(decodes).toEqual(['a-200.webp', imgOf('b').src]);
    chosen = 'a-400.webp';
    await switchBoard('phone');
    expect(imgOf('a')).toBe(a);
    await runIdle();
    expect(decodes).toEqual(['a-200.webp', imgOf('b').src, 'a-400.webp']);
  });

  /** An image still loading at the callback: `currentSrc` is '' until its decode resolves, and then 'x-324'. */
  const loading = (img: HTMLImageElement) => {
    const state = { chosen: '', calls: 0 };
    Object.defineProperty(img, 'currentSrc', { configurable: true, get: () => state.chosen });
    Object.defineProperty(img, 'decode', { configurable: true, value: () => { state.calls++; state.chosen = 'x-324'; return Promise.resolve(); } });
    return state;
  };

  test('an image that was loading is remembered by the copy it chose, so a change of the cards does not decode it again', async () => {
    const view = host();
    await settle();
    const a = loading(imgOf('a'));
    await runIdle();
    expect(a.calls).toBe(1);
    await view.hold(three);
    await runIdle();
    expect(decodes).toContain(imgOf('c').src);
    expect(a.calls).toBe(1);
  });

  test('its stand-in address is not remembered: loading again after a board switch, it is decoded again', async () => {
    renderIn(buildWorld(), closed());
    const a = loading(imgOf('a'));
    await runIdle();
    a.chosen = '';
    await switchBoard('phone');
    await runIdle();
    expect(a.calls).toBe(2);
  });

  test('nor is it when that decode rejects, as it does when the board switches while the copy loads', async () => {
    renderIn(buildWorld(), closed());
    const a = imgOf('a');
    let calls = 0;
    Object.defineProperty(a, 'currentSrc', { configurable: true, get: () => '' });
    Object.defineProperty(a, 'decode', { configurable: true, value: () => { calls++; return Promise.reject(new Error('EncodingError')); } });
    await runIdle();
    await switchBoard('phone');
    await runIdle();
    expect(calls).toBe(2);
  });

  test('a browser that keeps naming the old copy until the new one has loaded: the new one is decoded once it has', async () => {
    renderIn(buildWorld(), closed());
    const a = imgOf('a');
    let chosen = 'a-324.webp';
    Object.defineProperty(a, 'currentSrc', { configurable: true, get: () => chosen });
    await runIdle();
    await switchBoard('phone');
    await runIdle();
    expect(decodes).toEqual(['a-324.webp', imgOf('b').src]);
    chosen = 'a-648.webp';
    const before = requestIdle.mock.calls.length;
    a.dispatchEvent(new Event('load'));
    imgOf('b').dispatchEvent(new Event('load'));
    expect(requestIdle.mock.calls.length, 'one callback for all that loads before it runs').toBe(before + 1);
    await runIdle();
    expect(decodes).toEqual(['a-324.webp', imgOf('b').src, 'a-648.webp']);
  });

  test('a picture that loads after the hand opens asks for nothing', async () => {
    const view = host();
    /* The first callback runs before the hand opens: one still waiting would answer for the load below. */
    await runIdle();
    await view.open(true);
    const before = requestIdle.mock.calls.length;
    imgOf('a').dispatchEvent(new Event('load'));
    expect(requestIdle.mock.calls.length).toBe(before);
  });
});

describe('the hand\'s chips', () => {
  const rec = (key: string, alignment: 'sweet' | 'salty', play: CardFace['play'], kind: string): CardFace => ({ ...face(key, `Card ${key}`, alignment), play, kind });
  const a = rec('a', 'sweet', 'cast', 'Cast');
  const d = rec('d', 'salty', 'cast', 'Cast');
  const e = rec('e', 'salty', 'set', 'Set');
  const f = rec('f', 'salty', 'use', 'Use');
  const faces = [a, d, e, f];
  const holding = faces.map((c) => ({ card: c.key, held: 1 }));
  const sealed = (...n: readonly string[]) => n.map((pack) => ({ pack, kind: 'starter', at: '2026-12-01T00:00:00Z' }));
  const chipHand = (props: Partial<Parameters<typeof Hand>[0]> = {}, held = holding) => hand(held, { faces, ...props });
  const strip = () => screen.getByRole('group', { name: 'Filter your hand' });
  const chip = (name: string) => within(strip()).getByRole('button', { name });
  const press = async (...names: readonly string[]) => { for (const n of names) await userEvent.click(chip(n)); };
  const drawn = () => [...document.querySelectorAll('li.kb-hand-card')].map((li) => li.getAttribute('data-kb-card'));
  const cardButton = (key: string) => document.querySelector<HTMLElement>(`li[data-kb-card="${key}"] > button`)!;
  const showEvery = () => screen.getByRole('button', { name: 'Show every card' });

  test('on the Main board Tab goes from the last card to the strip, and Shift+Tab goes back, and from the first card to the strip\'s end', async () => {
    chipHand();
    const chips = within(strip()).getAllByRole('button');
    cardButton('f').focus();
    await userEvent.tab();
    expect(chips[0]).toHaveFocus();
    await userEvent.tab({ shift: true });
    expect(cardButton('f')).toHaveFocus();
    cardButton('a').focus();
    await userEvent.tab({ shift: true });
    expect(chips.at(-1)).toHaveFocus();
    await userEvent.tab();
    expect(cardButton('a')).toHaveFocus();
  });

  test('with nothing drawn Tab runs between the strip and Show every card, both ways, and stays in the hand', async () => {
    chipHand();
    await press('Sweet', 'Set');
    const chips = within(strip()).getAllByRole('button');
    chips.at(-1)!.focus();
    await userEvent.tab();
    expect(showEvery()).toHaveFocus();
    await userEvent.tab();
    expect(chips[0]).toHaveFocus();
    await userEvent.tab({ shift: true });
    expect(showEvery()).toHaveFocus();
    await userEvent.tab({ shift: true });
    expect(chips.at(-1)).toHaveFocus();
  });

  test('Show every card draws every card and focuses the first card, past a sealed pack', async () => {
    chipHand({ sealed: sealed('p1') });
    await press('Sweet', 'Set');
    await userEvent.click(showEvery());
    expect(drawn()).toEqual(['pack:p1', 'a', 'd', 'e', 'f']);
    expect(cardButton('a')).toHaveFocus();
  });

  test('two sealed packs are set aside while a chip is pressed, and come back when it is let go', async () => {
    chipHand({ sealed: sealed('p1', 'p2') });
    await press('Salty');
    expect(document.querySelectorAll('li[data-kb-pack]')).toHaveLength(0);
    expect(screen.getByRole('status')).toHaveTextContent(/^3 of 4 shown · 2 sealed packs hidden$/u);
    await press('Salty');
    expect(document.querySelectorAll('li[data-kb-pack]')).toHaveLength(2);
  });

  test('on the phone the status holds the longest words it can say from the start, the sealed packs among them, and none of them is said', async () => {
    phone();
    chipHand({ sealed: sealed('p1', 'p2') });
    const status = screen.getByRole('status');
    expect(status).toHaveAttribute('data-kb-longest', '4 of 4 shown · 2 sealed packs hidden');
    expect(status).toBeEmptyDOMElement();
    await press('Salty');
    expect(status).toHaveAttribute('data-kb-longest', '4 of 4 shown · 2 sealed packs hidden');
  });

  test('with one sealed pack the words say one pack, and with none they say none', async () => {
    chipHand({ sealed: sealed('p1') });
    await press('Salty');
    expect(screen.getByRole('status').textContent).toBe('3 of 4 shown · 1 sealed pack hidden');
    cleanup();
    chipHand();
    await press('Salty');
    expect(screen.getByRole('status').textContent).toBe('3 of 4 shown');
  });

  test('on the Main board the status holds no such room', () => {
    chipHand();
    expect(screen.getByRole('status')).not.toHaveAttribute('data-kb-longest');
  });

  test('every chip is a small button, and a pressed one is drawn as pressed', async () => {
    chipHand();
    for (const b of within(strip()).getAllByRole('button')) {
      expect(b).toHaveAttribute('data-kb-size', 's');
      expect(b).toHaveAttribute('data-kb-kind', 'secondary');
    }
    await press('Salty');
    expect(chip('Salty')).toHaveAttribute('data-kb-kind', 'primary');
  });

  test('the status is in the strip before any chip is pressed, and empty', () => {
    chipHand();
    expect(within(strip()).getByRole('status')).toBeEmptyDOMElement();
  });

  test('the strip stands where the whole hand\'s arc puts it, whatever a chip leaves', async () => {
    chipHand();
    const at = () => strip().style.getPropertyValue('--kb-hand-arc-top');
    const before = at();
    /* The highest card's place, so the strip clears every one. */
    const tops = [...document.querySelectorAll<HTMLElement>('li.kb-hand-card')].map((li) => parseFloat(li.style.getPropertyValue('--kb-fan-y')));
    expect(new Set(tops).size).toBeGreaterThan(1);
    expect(before).toBe(`${Math.min(...tops)}px`);
    await press('Sweet');
    expect(at()).toBe(before);
  });

  test('the card that holds the focus leaving the hand gives the focus to the first card drawn', async () => {
    let set!: (armed: string | null) => void;
    const Host = () => {
      const [armed, setArmed] = useState<string | null>('a');
      set = setArmed;
      return <div role="region" aria-label="Your hand"><Hand held={holding} faces={faces} armed={armed} vendingHref="/vending" onClose={() => {}} /></div>;
    };
    renderIn(buildWorld(), <Host />);
    await press('Salty');
    cardButton('a').focus();
    act(() => set(null));
    expect(drawn()).toEqual(['d', 'e', 'f']);
    expect(cardButton('d')).toHaveFocus();
  });

  /** The hand with what it holds set from outside, as a refresh sets it. */
  const refreshing = (props: Partial<Parameters<typeof Hand>[0]> = {}) => {
    let set!: (held: readonly { card: string; held: number }[]) => void;
    const Host = () => {
      const [held, setHeld] = useState<readonly { card: string; held: number }[]>(holding);
      set = setHeld;
      return <div role="region" aria-label="Your hand"><Hand held={held} faces={faces} vendingHref="/vending" onClose={() => {}} {...props} /></div>;
    };
    renderIn(buildWorld(), <Host />);
    return (...keys: readonly string[]) => act(() => set(holding.filter((h) => keys.includes(h.card))));
  };

  test('a chip whose last card goes is let go for good: a card of its flavor coming back does not press it again', async () => {
    const hold = refreshing();
    await press('Sweet');
    hold('d', 'e', 'f');
    expect(drawn()).toEqual(['d', 'e', 'f']);
    hold('a', 'd', 'e', 'f');
    expect(chip('Sweet')).toHaveAttribute('aria-pressed', 'false');
    expect(drawn()).toEqual(['a', 'd', 'e', 'f']);
  });

  test('a hand that reads as empty for a moment keeps its chips', async () => {
    const hold = refreshing();
    await press('Salty');
    hold();
    hold('a', 'd', 'e', 'f');
    expect(chip('Salty')).toHaveAttribute('aria-pressed', 'true');
  });

  test('a chip that holds the focus and goes gives the focus to the first card drawn', () => {
    const hold = refreshing();
    chip('Sweet').focus();
    hold('d', 'e', 'f');
    expect(cardButton('d')).toHaveFocus();
  });

  test('Show every card, focused and gone as the hand changes, gives the focus to the first card drawn', async () => {
    const hold = refreshing();
    await press('Sweet', 'Set');
    showEvery().focus();
    hold('d', 'e', 'f');
    expect(drawn()).toEqual(['e']);
    expect(cardButton('e')).toHaveFocus();
  });

  test('a hand that changes while the focus is elsewhere leaves the focus there', () => {
    const hold = refreshing();
    cardButton('a').focus();
    chip('Set').focus();
    hold('d', 'e', 'f');
    expect(chip('Set')).toHaveFocus();
  });

  describe('on the Phone board', () => {
    const scrollTo = vi.fn();
    beforeEach(() => {
      scrollTo.mockClear();
      (HTMLElement.prototype as { scrollTo?: unknown }).scrollTo = scrollTo;
      phone();
    });
    afterEach(() => { delete (HTMLElement.prototype as { scrollTo?: unknown }).scrollTo; });
    const behaviors = () => scrollTo.mock.calls.map((c) => (c[0] as { behavior: string }).behavior);
    let restore: () => void;
    beforeEach(() => { restore = stubLayout(104); });
    afterEach(() => restore());

    test.each([[false, 'smooth'], [true, 'instant']] as const)('a chip brings the first drawn card to the middle (instant: %s, %s)', async (instant, behavior) => {
      chipHand({ instant });
      scrollTo.mockClear();
      await press('Salty');
      expect(document.querySelector('ul.kb-hand-cards li[data-kb-card="d"]')).toBeInTheDocument();
      /* The first drawn card of the narrowed row is at its start. */
      expect(behaviors().at(-1)).toBe(behavior);
      expect(scrollTo.mock.calls.at(-1)![0]).toMatchObject({ left: 0 });
    });

    test('letting the last chip go brings the first card to the middle, past the sealed pack that comes back before it', async () => {
      chipHand({ sealed: sealed('p1') });
      await press('Salty');
      scrollTo.mockClear();
      await press('Salty');
      expect(drawn()).toEqual(['pack:p1', 'a', 'd', 'e', 'f']);
      /* a is the second place of the row, 66px along. */
      expect(scrollTo.mock.calls.at(-1)![0]).toMatchObject({ left: 66 });
    });

    test('a chip let go by the hand itself leaves the row where it is', async () => {
      const hold = refreshing();
      await press('Sweet');
      /* The focus is on a chip that stays, so no card is focused either. */
      chip('Set').focus();
      scrollTo.mockClear();
      hold('d', 'e', 'f');
      expect(drawn()).toEqual(['d', 'e', 'f']);
      expect(scrollTo).not.toHaveBeenCalled();
    });

    test('the opening card stays the one brought to the middle as the hand opens with a chip on', async () => {
      let set!: (open: boolean) => void;
      const Host = () => {
        const [open, setOpen] = useState(true);
        set = setOpen;
        return <div role="region" aria-label="Your hand"><Hand held={holding} faces={faces} opening="e" open={open} vendingHref="/vending" onClose={() => {}} /></div>;
      };
      renderIn(buildWorld(), <Host />);
      await press('Salty');
      act(() => set(false));
      scrollTo.mockClear();
      act(() => set(true));
      /* e is the second card of d, e, f: 66px along, the row 104 wide, the card 104 wide. */
      expect(scrollTo).toHaveBeenCalledTimes(1);
      expect(scrollTo.mock.calls[0]![0]).toMatchObject({ left: 66, behavior: 'instant' });
    });
  });
});

describe('typing to find a card', () => {
  const rec = (key: string, name: string, alignment: 'sweet' | 'salty', play: CardFace['play'], kind: string): CardFace => ({ ...face(key, name, alignment), play, kind, summary: '' });
  const apple = rec('apple', 'Apple', 'sweet', 'cast', 'Cast');
  const pear = rec('pear', 'Pear', 'salty', 'cast', 'Cast');
  const plum = rec('plum', 'Plum', 'salty', 'set', 'Set');
  const faces = [apple, pear, plum];
  const holding = faces.map((c) => ({ card: c.key, held: 1 }));
  const EVERY = ['apple', 'pear', 'plum'];
  const sealed = [{ pack: 'p1', kind: 'starter', at: '2026-12-01T00:00:00Z' }];
  const drawn = () => [...document.querySelectorAll('li.kb-hand-card:not([data-kb-pack])')].map((li) => li.getAttribute('data-kb-card'));
  const cardButton = (key: string) => document.querySelector<HTMLElement>(`li[data-kb-card="${key}"] > button`)!;
  const box = () => screen.queryByRole('searchbox', { name: 'Find a card in your hand' }) as HTMLInputElement | null;
  const find = () => screen.getByRole('button', { name: 'Find a card' });
  const chip = (name: string) => screen.getByRole('button', { name });

  /** A hand whose props the test changes, inside a dialog as the HUD draws it, beside an input of the page's. */
  const host = (first: Partial<Parameters<typeof Hand>[0]> = {}) => {
    let set!: (next: Partial<Parameters<typeof Hand>[0]>) => void;
    const Host = () => {
      const [props, setProps] = useState<Partial<Parameters<typeof Hand>[0]>>(first);
      set = (next) => setProps((was) => ({ ...was, ...next }));
      return (
        <>
          <input aria-label="Elsewhere" />
          <div className="kb-hand-drawer" role="dialog" aria-label="Your hand" tabIndex={-1}>
            <div><Hand held={holding} faces={faces} vendingHref="/vending" onClose={() => {}} {...props} /></div>
          </div>
        </>
      );
    };
    renderIn(buildWorld(), <Host />);
    return (next: Partial<Parameters<typeof Hand>[0]>) => act(() => set(next));
  };
  const typeOn = async (key: string, text: string) => {
    cardButton(key).focus();
    await userEvent.keyboard(text);
  };

  test('the box stands before Find at the strip\'s end, and Tab goes through chips, box, Find and cards, both ways', async () => {
    host();
    await userEvent.click(find());
    await userEvent.keyboard('p');
    const strip = screen.getByRole('group', { name: 'Filter your hand' });
    const stops = [...within(strip).getAllByRole('button').slice(0, -1), box()!, find(), ...EVERY.map(cardButton)];
    stops[0]!.focus();
    for (const next of [...stops.slice(1), stops[0]!]) {
      await userEvent.tab();
      expect(next).toHaveFocus();
    }
    for (const next of [...stops].reverse()) {
      await userEvent.tab({ shift: true });
      expect(next).toHaveFocus();
    }
  });

  test('a letter typed on a card that then leaves the hand gives the focus to the box, and to no card on the way', async () => {
    host();
    cardButton('apple').focus();
    const cards = vi.fn();
    document.querySelector('ul.kb-hand-cards')!.addEventListener('focusin', cards);
    await userEvent.keyboard('u');
    expect(drawn()).toEqual(['plum']);
    expect(box()).toHaveFocus();
    expect(cards).not.toHaveBeenCalled();
  });

  test('with no chips, Shift+Tab from the box goes to the last card', async () => {
    host({ faces: [apple], held: [holding[0]!] });
    await userEvent.click(find());
    await userEvent.keyboard('a');
    await userEvent.tab({ shift: true });
    expect(cardButton('apple')).toHaveFocus();
  });

  test('a hand of sealed packs only has no Find, and typing on a pack opens nothing', async () => {
    host({ held: [], sealed });
    expect(screen.queryByRole('button', { name: 'Find a card' })).toBeNull();
    screen.getByRole('button', { name: /sealed: open it/u }).focus();
    await userEvent.keyboard('p');
    expect(box()).toBeNull();
  });

  test('a key typed in an input outside the drawer, or on the page, opens nothing', async () => {
    host();
    await userEvent.type(screen.getByRole('textbox', { name: 'Elsewhere' }), 'pe');
    fireEvent.keyDown(document.body, { key: 'p' });
    expect(box()).toBeNull();
    expect(screen.getByRole('textbox', { name: 'Elsewhere' })).toHaveValue('pe');
  });

  test('a key typed on a chip, on Find or on the drawer itself opens the box with it', async () => {
    host();
    for (const from of [() => chip('Salty'), find, () => screen.getByRole('dialog')]) {
      from().focus();
      await userEvent.keyboard('p');
      expect(box()).toHaveValue('p');
      expect(box()).toHaveFocus();
      fireEvent.keyDown(box()!, { key: 'Escape' });
      expect(box()).toBeNull();
    }
  });

  test('the caret stands at the end, and a character typed on a card while the box holds text replaces it', async () => {
    host();
    await typeOn('plum', 'pl');
    expect(box()!.selectionStart).toBe(2);
    await typeOn('plum', 'm');
    expect(box()).toHaveValue('m');
    expect([box()!.selectionStart, box()!.selectionEnd]).toEqual([1, 1]);
  });

  test('a composing key on a card opens nothing, and in the box a composing Escape, Down or Enter does nothing', async () => {
    const onPick = vi.fn();
    host({ onPick });
    fireEvent.keyDown(cardButton('apple'), { key: 'p', isComposing: true });
    expect(box()).toBeNull();
    await typeOn('apple', 'plu');
    for (const key of ['Escape', 'ArrowDown', 'Enter']) {
      expect(fireEvent.keyDown(box()!, { key, isComposing: true })).toBe(true);
      expect(box()).toHaveValue('plu');
      expect(box()).toHaveFocus();
    }
    expect(onPick).not.toHaveBeenCalled();
  });

  test('typing where a pressed chip leaves nothing opens the box', async () => {
    host();
    await userEvent.click(chip('Sweet'));
    await userEvent.click(chip('Set'));
    screen.getByRole('button', { name: 'Show every card' }).focus();
    await userEvent.keyboard('p');
    expect(box()).toHaveValue('p');
    expect(box()).toHaveFocus();
    /* Escape lets the text go and keeps the chips, which still leave nothing. */
    fireEvent.keyDown(box()!, { key: 'Escape' });
    expect(screen.getByRole('button', { name: 'Show every card' })).toHaveFocus();
  });

  test('Escape focuses the first card past a sealed pack', async () => {
    host({ sealed });
    await typeOn('plum', 'p');
    fireEvent.keyDown(box()!, { key: 'Escape' });
    expect(cardButton('apple')).toHaveFocus();
  });

  test('Show every card closes the box', async () => {
    host();
    await typeOn('plum', 'zz');
    await userEvent.click(screen.getByRole('button', { name: 'Show every card' }));
    expect(box()).toBeNull();
    expect(drawn()).toEqual(EVERY);
  });

  test('a chip the hand lets go keeps the text', async () => {
    const set = host();
    await userEvent.click(chip('Set'));
    await typeOn('plum', 'p');
    set({ held: holding.slice(0, 2) });
    expect(box()).toHaveValue('p');
    expect(drawn()).toEqual(['apple', 'pear']);
  });

  test('a blank box closes as the focus leaves it, and one with text stays', async () => {
    host();
    await userEvent.click(find());
    await userEvent.tab({ shift: true });
    expect(box()).toBeNull();
    await userEvent.click(find());
    await userEvent.keyboard('p');
    await userEvent.tab({ shift: true });
    expect(box()).toHaveValue('p');
  });

  test('a blank box stays while the window alone loses the focus', async () => {
    host();
    await userEvent.click(find());
    fireEvent.blur(box()!);
    expect(box()).not.toBeNull();
  });

  test('a press on a chip or on Find leaves the focus in the box, so a blank box stays and nothing in the strip moves under the press', async () => {
    host();
    await userEvent.click(find());
    for (const pressed of [chip('Salty'), find()]) {
      expect(fireEvent.mouseDown(pressed)).toBe(false);
      await userEvent.click(pressed);
      expect(box()).toHaveFocus();
    }
    expect(chip('Salty')).toHaveAttribute('aria-pressed', 'true');
  });

  test('a press on a chip with no box open takes the focus as any button does', async () => {
    host();
    expect(fireEvent.mouseDown(chip('Salty'))).toBe(true);
    await userEvent.click(chip('Salty'));
    expect(chip('Salty')).toHaveFocus();
  });

  test('on the Phone board a letter typed on a card is left to the browser', () => {
    document.documentElement.setAttribute('data-kb-text-size', '150');
    (HTMLElement.prototype as { scrollTo?: unknown }).scrollTo = vi.fn();
    try {
      host();
      expect(fireEvent.keyDown(cardButton('plum'), { key: 'p' })).toBe(true);
      expect(box()).toBeNull();
    } finally {
      document.documentElement.removeAttribute('data-kb-text-size');
      delete (HTMLElement.prototype as { scrollTo?: unknown }).scrollTo;
    }
  });

  test('a press on a chip while the focus is on a card, with text in the box, takes the focus as any button does', async () => {
    host();
    await typeOn('plum', 'p');
    act(() => cardButton('plum').focus());
    expect(box()).toHaveValue('p');
    expect(fireEvent.mouseDown(chip('Salty'))).toBe(true);
  });

  test('a blank box that loses the focus to nothing closes, and the first card takes the focus', async () => {
    host();
    await userEvent.click(find());
    act(() => box()!.blur());
    expect(box()).toBeNull();
    expect(cardButton('apple')).toHaveFocus();
  });

  test('on the Phone board Show every card focuses the first card without scrolling the page', async () => {
    document.documentElement.setAttribute('data-kb-text-size', '150');
    (HTMLElement.prototype as { scrollTo?: unknown }).scrollTo = vi.fn();
    const focus = vi.spyOn(HTMLElement.prototype, 'focus');
    try {
      host();
      await userEvent.click(chip('Set'));
      await userEvent.click(chip('Sweet'));
      focus.mockClear();
      await userEvent.click(screen.getByRole('button', { name: 'Show every card' }));
      expect(cardButton('apple')).toHaveFocus();
      expect(focus.mock.calls[focus.mock.contexts.lastIndexOf(cardButton('apple'))]).toEqual([{ preventScroll: true }]);
    } finally {
      focus.mockRestore();
      document.documentElement.removeAttribute('data-kb-text-size');
      delete (HTMLElement.prototype as { scrollTo?: unknown }).scrollTo;
    }
  });

  test('Find with text in the box keeps the text, and puts the caret at its end', async () => {
    host();
    await typeOn('plum', 'pl');
    box()!.setSelectionRange(0, 0);
    act(() => cardButton('plum').focus());
    await userEvent.click(find());
    expect(box()).toHaveValue('pl');
    expect(box()).toHaveFocus();
    expect(box()!.selectionStart).toBe(2);
  });

  test('Down with no name matching focuses the first drawn card, and with none drawn Show every card', async () => {
    host({ faces: [apple, { ...pear, tagline: 'juicy' }, { ...plum, tagline: 'juicy' }] });
    await typeOn('apple', 'juicy');
    await userEvent.keyboard('{ArrowDown}');
    expect(cardButton('pear')).toHaveFocus();
    await typeOn('pear', 'zz');
    await userEvent.keyboard('{Enter}');
    expect(screen.getByRole('button', { name: 'Show every card' })).toHaveFocus();
  });

  test('Enter on one card that is drawn only because it is armed focuses it and presses nothing', async () => {
    const onPick = vi.fn();
    host({ onPick, armed: 'plum' });
    await typeOn('apple', 'zz');
    expect(drawn()).toEqual(['plum']);
    await userEvent.keyboard('{Enter}');
    expect(onPick).not.toHaveBeenCalled();
    expect(cardButton('plum')).toHaveFocus();
  });

  test('Enter on the one card left, with no onPick, focuses it', async () => {
    host();
    await typeOn('apple', 'plum{Enter}');
    expect(cardButton('plum')).toHaveFocus();
  });

  test('the render that closes the hand still shows the narrowed cards, and the next opening shows every card', async () => {
    const set = host();
    await typeOn('apple', 'plum');
    set({ open: false });
    expect(drawn()).toEqual(['plum']);
    set({ open: true });
    expect(box()).toBeNull();
    expect(drawn()).toEqual(EVERY);
  });

  test('the text goes when the layout becomes the Phone board\'s', async () => {
    (HTMLElement.prototype as { scrollTo?: unknown }).scrollTo = vi.fn();
    try {
      host();
      await typeOn('apple', 'plum');
      expect(drawn()).toEqual(['plum']);
      await act(async () => { phone(); });
      await waitFor(() => expect(drawn()).toEqual(EVERY));
      expect(box()).toBeNull();
    } finally { delete (HTMLElement.prototype as { scrollTo?: unknown }).scrollTo; }
  });
});
