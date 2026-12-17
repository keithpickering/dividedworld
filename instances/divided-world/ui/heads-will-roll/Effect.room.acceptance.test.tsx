/**
 * Heads Will Roll steps only in a box with area (docs/plans/2026-12-17-sweep-settle-plan.md, Task 1). The frames, the intersection observer and the resize observer are faked and driven by hand;
 * the box is the one `getBoundingClientRect` is told (jsdom has no layout), so a box of 0 x 0 is a layout that has not happened yet. Motion is read through the DOM: each head's `style.transform`, and
 * whether a frame callback is pending.
 */
import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { EffectProps } from '../../../../engine/ui/cards/types.ts';
import type { Chip, ReactionDeck } from '../../../../engine/ui/reactions/deck.ts';
import { renderInWorld } from '../../../../engine/ui/test-world.tsx';
import { HeadsWillRollEffect } from './Effect.tsx';

const post = { id: 'post-1', character: 'author', kind: 'post', thread: 't', payload: { body: 'Hello.' }, currentPayload: { body: 'Hello.' }, targetActId: null, seq: 1, createdAt: '2026-11-27T10:00:00.000Z', editedAt: null, shownEditedAt: null };
const chip = (key: string, emoji: string, count: number, extra: Partial<Chip> = {}): Chip => ({ key, name: key, emoji, quadrant: null, count, open: true, pending: null, local: false, retired: false, ...extra });
const CHIPS = [chip('tea', 'T', 1), chip('wow', 'W', 2, { local: true }), chip('fire', 'F', 6)];

function deckOf() {
  const press = vi.fn((_kind: string) => 'held' as const);
  const deck: ReactionDeck = {
    chips: CHIPS, own: [], pending: [], canReact: true, press, undo: () => {},
    refusal: null, landed: null, picker: { isOpen: false, open: vi.fn(), close: () => {} },
  };
  return { deck, press };
}

const propsOf = (deck: ReactionDeck, still: boolean): EffectProps => ({
  post, plays: [], states: {}, released: new Set<string>(), written: new Map(), reader: { author: false, caster: false }, place: 'thread', reach: 'post', still, moment: null,
  show: () => {}, followed: () => {}, ink: { claim: () => () => {}, topAt: () => false }, holdScreen: () => {}, marks: null, save: async () => ({ ok: false as const, error: 'no' }), release: async () => ({ ok: false as const, error: 'no' }),
  nameOf: () => 'Spritey', give: async () => ({ ok: false as const, error: 'no' }), moreGifts: async () => {}, wallet: null, covered: false,
  reactions: deck,
  children: <p>Hello.</p>,
}) as unknown as EffectProps;

let queue = new Map<number, FrameRequestCallback>();
let nextId = 1;
let clock = 0;
/* Run every pending frame once, a sixteenth of a second after the last. */
const frame = () => { const run = [...queue.values()]; queue.clear(); clock += 16; for (const cb of run) cb(clock); };
const frames = (n: number) => { for (let i = 0; i < n; i++) act(() => frame()); };

let intersections: { cb: IntersectionObserverCallback; seen: Set<Element> }[] = [];
class FakeIntersection {
  readonly entry = { cb: undefined as unknown as IntersectionObserverCallback, seen: new Set<Element>() };
  constructor(cb: IntersectionObserverCallback) { this.entry.cb = cb; intersections.push(this.entry); }
  observe(el: Element) { this.entry.seen.add(el); }
  unobserve(el: Element) { this.entry.seen.delete(el); }
  disconnect() { this.entry.seen.clear(); }
  takeRecords() { return []; }
}
const see = (isIntersecting: boolean) => act(() => { for (const o of intersections) for (const el of o.seen) o.cb([{ target: el, isIntersecting } as IntersectionObserverEntry], o as unknown as IntersectionObserver); });

let resizes: (() => void)[] = [];
class FakeResize {
  constructor(cb: () => void) { resizes.push(cb); }
  observe() {}
  unobserve() {}
  disconnect() {}
}
let box = { w: 300, h: 200 };
/* The box changes and the resize observers report. */
const resizeTo = (w: number, h: number) => { box = { w, h }; act(() => { for (const cb of [...resizes]) cb(); }); };

function mount(o: { still?: boolean } = {}) {
  const { deck, press } = deckOf();
  renderInWorld(<HeadsWillRollEffect {...propsOf(deck, o.still ?? false)} />);
  return { press };
}
const heads = () => screen.queryAllByRole('button') as HTMLElement[];
const transforms = () => heads().map((h) => h.style.transform).join('|');

beforeEach(() => {
  queue = new Map(); nextId = 1; clock = 0; intersections = []; resizes = []; box = { w: 300, h: 200 };
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => { const id = nextId++; queue.set(id, cb); return id; });
  vi.stubGlobal('cancelAnimationFrame', (id: number) => { queue.delete(id); });
  vi.stubGlobal('IntersectionObserver', FakeIntersection);
  vi.stubGlobal('ResizeObserver', FakeResize);
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(() => ({ x: 0, y: 0, left: 0, top: 0, right: box.w, bottom: box.h, width: box.w, height: box.h, toJSON: () => ({}) }));
  document.documentElement.setAttribute('data-kb-motion', 'full');
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  document.documentElement.removeAttribute('data-kb-motion');
});

describe('Heads Will Roll: the heads step only in a box with area', () => {
  test('[holds] full motion, in view, a box of 300 x 200: frames are requested and the heads move across them', () => {
    mount();
    see(true);
    expect(queue.size).toBeGreaterThan(0);
    frames(2);
    const before = transforms();
    frames(10);
    expect(transforms()).not.toBe(before);
  });

  test('full motion, in view, a box of 0 x 0: no frame is pending once the mount settles, and the heads stay where they are across any number of frames', () => {
    box = { w: 0, h: 0 };
    mount();
    see(true);
    expect(queue.size, 'no requestAnimationFrame call is pending').toBe(0);
    const before = transforms();
    frames(30);
    expect(transforms()).toBe(before);
  });

  test('full motion, in view, a box of 0 x 0: each head\'s transform is the same after any number of frames', () => {
    box = { w: 0, h: 0 };
    mount();
    see(true);
    const before = transforms();
    frames(30);
    expect(transforms()).toBe(before);
  });

  test('a box of 300 x 200 that then measures 0 x 0 (the observer reports): the heads moved, then a pending frame is cancelled and the transforms stop changing', () => {
    mount();
    see(true);
    frames(3);
    const moving = transforms();
    frames(5);
    expect(transforms(), 'it moves while the box has area').not.toBe(moving);
    resizeTo(0, 0);
    expect(queue.size, 'the pending frame is cancelled').toBe(0);
    const after = transforms();
    frames(30);
    expect(transforms()).toBe(after);
  });

  test('a box of 0 x 0 that then measures 300 x 200 (the observer reports): no frames, then frames from the report on', () => {
    box = { w: 0, h: 0 };
    mount();
    see(true);
    expect(queue.size, 'none while the box has no area').toBe(0);
    resizeTo(300, 200);
    expect(queue.size).toBeGreaterThan(0);
    frames(2);
    const before = transforms();
    frames(10);
    expect(transforms()).not.toBe(before);
  });

  test('[holds] a box of 0 x 0 that measures 300 x 200 (the observer reports): frames run from the report on', () => {
    box = { w: 0, h: 0 };
    mount();
    see(true);
    resizeTo(300, 200);
    frames(2);
    const before = transforms();
    frames(10);
    expect(transforms()).not.toBe(before);
  });

  test('[holds] not in view, a box of 300 x 200: no frames', () => {
    mount();
    see(false);
    expect(queue.size).toBe(0);
    const before = transforms();
    frames(5);
    expect(transforms()).toBe(before);
  });

  test('[holds] History\'s still, in view, a box of 300 x 200: no frames', () => {
    mount({ still: true });
    see(true);
    expect(queue.size).toBe(0);
    const before = transforms();
    frames(5);
    expect(transforms()).toBe(before);
  });

  test('[holds] reduced motion, in view, a box of 300 x 200: no frames, and a set-down every 10 s moves the heads', () => {
    document.documentElement.setAttribute('data-kb-motion', 'reduce');
    mount();
    see(true);
    expect(queue.size).toBe(0);
    const first = transforms();
    act(() => { vi.advanceTimersByTime(9_999); });
    expect(transforms()).toBe(first);
    act(() => { vi.advanceTimersByTime(2); });
    expect(transforms()).not.toBe(first);
  });

  test('[holds] reduced motion, in view, a box of 0 x 0: no frames, and the set-down timer is pending as it is with area', () => {
    document.documentElement.setAttribute('data-kb-motion', 'reduce');
    const withArea = (() => { mount(); see(true); const n = vi.getTimerCount(); cleanup(); queue.clear(); intersections = []; resizes = []; return n; })();
    expect(withArea).toBeGreaterThan(0);
    box = { w: 0, h: 0 };
    mount();
    see(true);
    expect(queue.size).toBe(0);
    expect(vi.getTimerCount()).toBe(withArea);
    act(() => { vi.advanceTimersByTime(30_000); });
    expect(queue.size).toBe(0);
  });

  test('[holds] every head is drawn as on main and carries a transform from its first paint, whatever the box or the motion', () => {
    for (const [w, h, motion, still] of [[300, 200, 'full', false], [0, 0, 'full', false], [300, 200, 'reduce', false], [0, 0, 'reduce', false], [300, 200, 'full', true]] as const) {
      cleanup();
      queue.clear(); intersections = []; resizes = [];
      box = { w, h };
      document.documentElement.setAttribute('data-kb-motion', motion);
      mount({ still });
      expect(heads().map((b) => b.getAttribute('aria-label')), `${w}x${h} ${motion} ${still}`).toEqual([
        'F 6, press to catch',
        'W 2, press to catch, an Overreaction',
        'T 1, press to catch',
        'React, press to pick a new reaction',
      ]);
      for (const head of heads()) expect(head.style.transform, `${w}x${h} ${motion} ${still}`).not.toBe('');
    }
  });

  test('[holds] a reel started on a head runs to its end and lands while the box has no area', () => {
    box = { w: 0, h: 0 };
    const { press } = mount();
    see(true);
    act(() => { fireEvent.keyDown(heads()[1]!, { key: 'Enter' }); });
    expect(document.querySelector('.dw-hwr-reel')).not.toBeNull();
    expect(press).not.toHaveBeenCalled();
    act(() => { vi.advanceTimersByTime(20_000); });
    expect(press).toHaveBeenCalledTimes(1);
    expect(press).toHaveBeenCalledWith('wow');
    expect(document.querySelector('.dw-hwr-reel')).toBeNull();
  });

  test('a reel started while the box has area still runs to its end and lands after the frames stop', () => {
    const { press } = mount();
    see(true);
    frames(3);
    act(() => { fireEvent.keyDown(heads()[1]!, { key: 'Enter' }); });
    expect(document.querySelector('.dw-hwr-reel')).not.toBeNull();
    resizeTo(0, 0);
    expect(queue.size, 'the frames have stopped').toBe(0);
    expect(document.querySelector('.dw-hwr-reel'), 'the reel runs on').not.toBeNull();
    act(() => { vi.advanceTimersByTime(20_000); });
    expect(press).toHaveBeenCalledTimes(1);
    expect(press).toHaveBeenCalledWith('wow');
    expect(document.querySelector('.dw-hwr-reel')).toBeNull();
  });
});
