/**
 * Heads Will Roll's effect (docs/plans/2026-11-27-season-two-cards-plan.md, Task 7; design sections 1.3 and 2): the post's live reaction tiles are round heads that the orbit
 * (orbit.ts) moves each frame, every head a real button in mass order, with the React head last. The deck is faked, so a test sees each press and each picker call; the frames
 * and the observers are faked and flushed by hand, and jsdom has no layout, so the host's box is the one `getBoundingClientRect` is told.
 */
import { useMemo, useState } from 'react';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { Act } from '../../../../engine/ui/data/api.ts';
import type { CardView, EffectProps } from '../../../../engine/ui/cards/types.ts';
import type { Chip, ReactionDeck } from '../../../../engine/ui/reactions/deck.ts';
import { viewProblems } from '../../../../engine/ui/cards/lens-words.ts';
import { NO_INK } from '../../../../engine/ui/cards/claims.ts';
import { bandSlot } from '../../../../engine/ui/cards/effect-bands.ts';
import { useGround, type GroundNow } from '../../../../engine/ui/cards/ground.tsx';
import { renderInWorld } from '../../../../engine/ui/test-world.tsx';
import { liftedOver } from '../../../../engine/ui/cards/body.ts';
import { reelSeconds } from './orbit.ts';

/* The orbit is the real one; its steps are counted. */
const steps = vi.hoisted(() => ({ n: 0, project: 0, setHeads: 0, setSettings: 0, downs: [] as number[], orbit: null as null | { bodies: () => readonly { id: string; size: number; middle: boolean; pace: number }[] } }));
vi.mock('./orbit.ts', async (original) => {
  const actual = await original<typeof import('./orbit.ts')>();
  return {
    ...actual,
    createOrbit: (...args: Parameters<typeof actual.createOrbit>) => {
      const orbit = actual.createOrbit(...args);
      steps.orbit = orbit;
      return { ...orbit, step: (dt: number) => { steps.n++; orbit.step(dt); }, project: () => { steps.project++; return orbit.project(); }, setHeads: (h: Parameters<typeof orbit.setHeads>[0]) => { steps.setHeads++; orbit.setHeads(h); }, setSettings: (x: Parameters<typeof orbit.setSettings>[0]) => { steps.setSettings++; orbit.setSettings(x); }, setDown: (n: number) => { steps.downs.push(n); orbit.setDown(n); } };
    },
  };
});
import { HeadsWillRollEffect } from './Effect.tsx';

const post = { id: 'post-1', character: 'author', kind: 'post', thread: 't', payload: { body: 'Hello.' }, currentPayload: { body: 'Hello.' }, targetActId: null, seq: 1, createdAt: '2026-11-27T10:00:00.000Z', editedAt: null, shownEditedAt: null } as unknown as Act;
const chip = (key: string, emoji: string, count: number, extra: Partial<Chip> = {}): Chip => ({ key, name: key, emoji, quadrant: null, count, open: true, pending: null, local: false, retired: false, ...extra });
/* Three kinds: the heaviest first is "fire" (6), then the Overreaction "wow" (2 x 2 = 4 by default), then "tea" (1). */
const CHIPS = [chip('tea', 'T', 1), chip('wow', 'W', 2, { local: true }), chip('fire', 'F', 6)];

interface DeckOptions { readonly chips?: readonly Chip[]; readonly canReact?: boolean; readonly own?: string[]; readonly refusal?: string | null }
function deckOf(o: DeckOptions = {}) {
  const press = vi.fn((_kind: string) => 'held' as const);
  const open = vi.fn();
  const deck: ReactionDeck = {
    chips: o.chips ?? CHIPS, own: (o.own ?? []).map((kind) => ({ act: `a-${kind}`, kind, character: 'c1' })), pending: [], canReact: o.canReact ?? true, press, undo: () => {},
    refusal: o.refusal ?? null, landed: null, picker: { isOpen: false, open, close: () => {} },
  };
  return { deck, press, open };
}

const propsOf = (deck: ReactionDeck | undefined, views: (CardView | null)[], still = false, covered = false): EffectProps => ({
  post, plays: [], states: {}, released: new Set<string>(), written: new Map(), reader: { author: false, caster: false }, place: 'thread', reach: 'post', still, moment: null,
  show: (v: CardView | null) => { views.push(v); }, followed: () => {}, ink: NO_INK, holdScreen: () => {}, marks: null, save: async () => ({ ok: false as const, error: 'no' }), release: async () => ({ ok: false as const, error: 'no' }),
  nameOf: () => 'Spritey', give: async () => ({ ok: false as const, error: 'no' }), moreGifts: async () => {}, wallet: null, covered,
  ...(deck ? { reactions: deck } : {}),
  children: <p>Hello.</p>,
}) as unknown as EffectProps;

/* A fake rAF flushed by hand, a fake IntersectionObserver the test drives, and a 300 x 200 box. */
let queue = new Map<number, FrameRequestCallback>();
let nextId = 1;
const flush = (t: number) => { const run = [...queue.values()]; queue.clear(); for (const cb of run) cb(t); };
let observers: { cb: IntersectionObserverCallback; seen: Set<Element> }[] = [];
class FakeObserver {
  readonly entry = { cb: undefined as unknown as IntersectionObserverCallback, seen: new Set<Element>() };
  constructor(cb: IntersectionObserverCallback) { this.entry.cb = cb; observers.push(this.entry); }
  observe(el: Element) { this.entry.seen.add(el); }
  unobserve(el: Element) { this.entry.seen.delete(el); }
  disconnect() { this.entry.seen.clear(); }
  takeRecords() { return []; }
}
const see = (isIntersecting: boolean) => act(() => { for (const o of observers) for (const el of o.seen) o.cb([{ target: el, isIntersecting } as IntersectionObserverEntry], o as unknown as IntersectionObserver); });

function mount(deck: ReactionDeck | undefined, o: { still?: boolean; covered?: boolean } = {}) {
  const views: (CardView | null)[] = [];
  const world = renderInWorld(<HeadsWillRollEffect {...propsOf(deck, views, o.still ?? false, o.covered ?? false)} />);
  return { ...world, views };
}
const heads = () => screen.queryAllByRole('button');
const labels = () => heads().map((b) => b.getAttribute('aria-label'));

beforeEach(() => {
  queue = new Map(); nextId = 1; observers = []; steps.n = 0; steps.project = 0; steps.setHeads = 0; steps.setSettings = 0; steps.downs = [];
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => { const id = nextId++; queue.set(id, cb); return id; });
  vi.stubGlobal('cancelAnimationFrame', (id: number) => { queue.delete(id); });
  vi.stubGlobal('IntersectionObserver', FakeObserver);
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(() => ({ x: 0, y: 0, left: 0, top: 0, right: 300, bottom: 200, width: 300, height: 200, toJSON: () => ({}) }));
  document.documentElement.setAttribute('data-kb-motion', 'full');
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('Heads Will Roll: the heads', () => {
  test('three kinds make three heads in mass order, with the React head last', () => {
    mount(deckOf().deck);
    expect(labels()).toEqual([
      'F 6, press to catch',
      'W 2, press to catch, an Overreaction',
      'T 1, press to catch',
      'React, press to pick a new reaction',
    ]);
  });

  test('a head is its emoji alone, floating: no ball under it and no count drawn, the count said in its label and shown by its size', () => {
    mount(deckOf().deck);
    const kinds = heads().slice(0, -1);
    expect(kinds.map((h) => h.querySelector('.dw-hwr-face')?.textContent)).toEqual(['F', 'W', 'T']);
    expect(document.querySelector('.dw-hwr-ball')).toBeNull();
    expect(heads().at(-1)!.querySelector('.dw-hwr-face')?.textContent).toBe('+');
  });

  test('the emoji itself rolls as the head moves, and the React head\'s "+" does not', () => {
    mount(deckOf().deck);
    const face = heads()[0]!.querySelector<HTMLElement>('.dw-hwr-face')!;
    expect(face.style.transform).toMatch(/^rotate\(/);
    expect(heads().at(-1)!.querySelector<HTMLElement>('.dw-hwr-face')!.style.transform, 'the "+" stays upright: turned, it reads as a close').toBe('');
  });

  test("a kind the reader sent says it is theirs, and a pending one says how to undo it", () => {
    mount(deckOf({ own: ['fire'], chips: [chip('fire', 'F', 6), chip('tea', 'T', 1, { pending: { kind: 'tea', until: 0 } as never })] }).deck);
    expect(labels().slice(0, 2)).toEqual(['F 6, press to catch, yours', 'T 1, press to catch, counting soon, press to undo']);
  });

  test('a new kind joins at a count of one, whatever its chip says', () => {
    mount(deckOf({ chips: [chip('fire', 'F', 6), chip('new', 'N', 0)] }).deck);
    expect(labels()[1]).toBe('N 1, press to catch');
  });

  test('a pointer press catches the head at once, once', () => {
    const { deck, press } = deckOf();
    mount(deck);
    fireEvent.pointerDown(heads()[0]!, { button: 0, pointerType: 'mouse' });
    fireEvent.click(heads()[0]!);
    expect(press).toHaveBeenCalledTimes(1);
    expect(press).toHaveBeenCalledWith('fire');
  });

  test('Enter starts a reel-in and the reaction lands after the computed time', () => {
    const { deck, press } = deckOf();
    const m = mount(deck);
    const seconds = reelSeconds(0, { reelBase: 0.8, reelPerSpeed: 0.12 });
    act(() => { fireEvent.keyDown(heads()[1]!, { key: 'Enter' }); });
    expect(press).not.toHaveBeenCalled();
    expect(document.querySelector('.dw-hwr-reel')).not.toBeNull();
    expect(lastView(m).state).toBe('Reeling in a head');
    act(() => { vi.advanceTimersByTime(seconds * 1000 - 1); });
    expect(press).not.toHaveBeenCalled();
    act(() => { vi.advanceTimersByTime(2); });
    expect(press).toHaveBeenCalledTimes(1);
    expect(press).toHaveBeenCalledWith('wow');
    expect(document.querySelector('.dw-hwr-reel')).toBeNull();
  });

  test('Space reels in too, and a second Enter cancels it', () => {
    const { deck, press } = deckOf();
    mount(deck);
    act(() => { fireEvent.keyDown(heads()[0]!, { key: ' ' }); });
    expect(document.querySelector('.dw-hwr-reel')).not.toBeNull();
    act(() => { fireEvent.keyDown(heads()[0]!, { key: 'Enter' }); });
    expect(document.querySelector('.dw-hwr-reel')).toBeNull();
    act(() => { vi.advanceTimersByTime(10_000); });
    expect(press).not.toHaveBeenCalled();
  });

  test('a press the browser reports only as a click (an assistive switch) reels in as a key does', () => {
    const { deck, press } = deckOf();
    mount(deck);
    act(() => { fireEvent.click(heads()[0]!); });
    expect(press).not.toHaveBeenCalled();
    act(() => { vi.advanceTimersByTime(1000); });
    expect(press).toHaveBeenCalledWith('fire');
  });

  test('under still the heads stand still and a pointer press reels in too, for the time the moving head would take', () => {
    const { deck, press } = deckOf();
    mount(deck, { still: true });
    see(true);
    expect(queue.size).toBe(0);
    const bodies = steps.orbit!.bodies();
    const secondsOf = (id: string) => {
      const b = bodies.find((x) => x.id === id)!;
      return reelSeconds(b.pace / b.size, { reelBase: 0.8, reelPerSpeed: 0.12 });
    };
    const middleId = bodies.find((b) => b.middle && b.id !== 'react')!.id;
    const moonId = bodies.find((b) => !b.middle && b.id !== 'react')!.id;
    for (const id of [middleId, moonId]) {
      const button = document.querySelector<HTMLElement>(`[data-head="${id}"]`)!;
      const key = id.slice(2);
      press.mockClear();
      fireEvent.pointerDown(button, { button: 0, pointerType: 'mouse' });
      fireEvent.click(button);
      const ms = secondsOf(id) * 1000;
      expect(ms).toBeGreaterThan(800);
      act(() => { vi.advanceTimersByTime(ms - 2); });
      expect(press).not.toHaveBeenCalled();
      act(() => { vi.advanceTimersByTime(4); });
      expect(press).toHaveBeenCalledWith(key);
    }
    expect(steps.n).toBe(0);
  });

  test('a press that left without a click does not swallow a switch click that follows', () => {
    const { deck, press } = deckOf();
    mount(deck);
    fireEvent.pointerDown(heads()[0]!, { button: 0, pointerType: 'touch' });
    expect(press).toHaveBeenCalledTimes(1);
    fireEvent.pointerCancel(heads()[0]!);
    act(() => { fireEvent.click(heads()[0]!); });
    expect(document.querySelector('.dw-hwr-reel')).not.toBeNull();
  });

  test('a real touch tap (down, up, leave, click) catches a moving head exactly once', () => {
    const { deck, press } = deckOf();
    mount(deck);
    const h = heads()[0]!;
    fireEvent.pointerDown(h, { button: 0, pointerType: 'touch' });
    fireEvent.pointerUp(h, { button: 0, pointerType: 'touch' });
    fireEvent.pointerLeave(h, { pointerType: 'touch' });
    fireEvent.click(h);
    expect(press).toHaveBeenCalledTimes(1);
    expect(document.querySelector('.dw-hwr-reel')).toBeNull();
  });

  test('a real touch tap under still starts one reel that lands once and is not cancelled by its click', () => {
    const { deck, press } = deckOf();
    mount(deck, { still: true });
    see(true);
    const h = heads()[0]!;
    fireEvent.pointerDown(h, { button: 0, pointerType: 'touch' });
    fireEvent.pointerUp(h, { button: 0, pointerType: 'touch' });
    fireEvent.pointerLeave(h, { pointerType: 'touch' });
    fireEvent.click(h);
    expect(document.querySelector('.dw-hwr-reel')).not.toBeNull();
    act(() => { vi.advanceTimersByTime(10_000); });
    expect(press).toHaveBeenCalledTimes(1);
  });

  test('a press dragged off before release, with no click, does not swallow a later switch click', () => {
    const { deck } = deckOf();
    mount(deck);
    const h = heads()[0]!;
    fireEvent.pointerDown(h, { button: 0, pointerType: 'mouse' });
    fireEvent.pointerLeave(h, { pointerType: 'mouse' });
    act(() => { fireEvent.click(h); });
    expect(document.querySelector('.dw-hwr-reel')).not.toBeNull();
  });

  test('a pointer press on the React head opens nothing until its click, so the release does not land on the picker it opened and close it', () => {
    const { deck, open } = deckOf();
    mount(deck);
    const react = heads().at(-1)!;
    fireEvent.pointerDown(react, { button: 0, pointerType: 'touch' });
    expect(open).not.toHaveBeenCalled();
    fireEvent.pointerUp(react, { button: 0, pointerType: 'touch' });
    fireEvent.pointerLeave(react, { pointerType: 'touch' });
    fireEvent.click(react);
    expect(open).toHaveBeenCalledTimes(1);
    expect(open).toHaveBeenCalledWith(react, true);
  });

  test('the React head opens the picker with only the new kinds, and a press on it needs no reel', () => {
    const { deck, open, press } = deckOf();
    mount(deck);
    const react = heads().at(-1)!;
    fireEvent.pointerDown(react, { button: 0, pointerType: 'mouse' });
    fireEvent.click(react);
    expect(open).toHaveBeenCalledTimes(1);
    expect(open).toHaveBeenCalledWith(react, true);
    expect(press).not.toHaveBeenCalled();
  });

  test("on the author's own screen the heads are plain: no React head, no button, no press", () => {
    const { deck, press, open } = deckOf({ canReact: false });
    mount(deck);
    expect(heads()).toHaveLength(0);
    const plain = screen.getAllByRole('img');
    expect(plain.map((p) => p.getAttribute('aria-label'))).toEqual(['F 6', 'W 2, an Overreaction', 'T 1']);
    fireEvent.pointerDown(plain[0]!, { button: 0 });
    fireEvent.click(plain[0]!);
    expect(press).not.toHaveBeenCalled();
    expect(open).not.toHaveBeenCalled();
  });

  test('a refusal from the server is said in a status line', () => {
    mount(deckOf({ refusal: 'You have used all your reactions.' }).deck);
    expect(screen.getByRole('status').textContent).toContain('You have used all your reactions.');
  });

  test("the post's words are drawn, and a post without a deck (a moment, History) has words and no heads", () => {
    mount(undefined);
    expect(screen.getByText('Hello.')).toBeTruthy();
    expect(heads()).toHaveLength(0);
  });

  test('a pointer catch follows the cue once, and mounting, a head in view, or a reel not yet landed follows nothing', () => {
    const followed = vi.fn();
    const { deck, press } = deckOf();
    renderInWorld(<HeadsWillRollEffect {...{ ...propsOf(deck, []), followed } as EffectProps} />);
    see(true);
    expect(followed).not.toHaveBeenCalled();
    fireEvent.pointerDown(heads()[0]!, { button: 0, pointerType: 'mouse' });
    expect(press).toHaveBeenCalledTimes(1);
    expect(followed).toHaveBeenCalledTimes(1);
    fireEvent.pointerUp(heads()[0]!);
    fireEvent.pointerDown(heads()[1]!, { button: 0, pointerType: 'mouse' });
    expect(followed).toHaveBeenCalledTimes(1);
  });

  test('a reel-in follows the cue when the reaction lands, not when it starts', () => {
    const followed = vi.fn();
    const { deck, press } = deckOf();
    renderInWorld(<HeadsWillRollEffect {...{ ...propsOf(deck, []), followed } as EffectProps} />);
    const seconds = reelSeconds(0, { reelBase: 0.8, reelPerSpeed: 0.12 });
    act(() => { fireEvent.keyDown(heads()[1]!, { key: 'Enter' }); });
    act(() => { vi.advanceTimersByTime(seconds * 1000 - 1); });
    expect(followed).not.toHaveBeenCalled();
    act(() => { vi.advanceTimersByTime(2); });
    expect(press).toHaveBeenCalledTimes(1);
    expect(followed).toHaveBeenCalledTimes(1);
  });

  test('a reel landing with the deck gone follows nothing: there was nothing to take the catch', () => {
    const followed = vi.fn();
    const press = vi.fn((_kind: string) => 'held' as const);
    let drop: () => void = () => {};
    function Host() {
      const [on, set] = useState(true);
      drop = () => set(false);
      const deck = useMemo(() => ({ ...deckOf().deck, press }), []);
      return <HeadsWillRollEffect {...{ ...propsOf(on ? deck : undefined, []), followed } as EffectProps} />;
    }
    renderInWorld(<Host />);
    act(() => { fireEvent.keyDown(heads()[1]!, { key: 'Enter' }); });
    act(() => { drop(); });
    act(() => { vi.advanceTimersByTime(10_000); });
    expect(press).not.toHaveBeenCalled();
    expect(followed).not.toHaveBeenCalled();
  });

  test('followed is never said by the post coming into view, live or in a moment', () => {
    for (const moment of [null, { at: 1 }] as const) {
      const followed = vi.fn();
      const props = { ...propsOf(deckOf().deck, []), followed, moment } as EffectProps;
      const { unmount } = renderInWorld(<HeadsWillRollEffect {...props} />);
      see(true);
      expect(followed).not.toHaveBeenCalled();
      unmount();
    }
  });

  test('its Lens view is a short status that says how the reel-in works by key', () => {
    const m = mount(deckOf().deck);
    const view = lastView(m);
    expect(viewProblems(view, { holds: false, covers: false })).toEqual([]);
    expect(view.report).toMatch(/Enter or Space/);
    expect(view.report).toMatch(/again to cancel/);
  });
});

const lastView = (m: { views: (CardView | null)[] }) => m.views.filter(Boolean).at(-1)!;

describe('Heads Will Roll: what it costs', () => {
  test('an off-screen effect does not step, and one on screen steps each frame until it is covered or gone', () => {
    const m = mount(deckOf().deck);
    expect(queue.size).toBe(0);
    flush(16); flush(32);
    expect(steps.n).toBe(0);
    see(true);
    expect(queue.size).toBe(1);
    flush(16); flush(32); flush(48);
    expect(steps.n).toBe(3);
    see(false);
    expect(queue.size).toBe(0);
    flush(64);
    expect(steps.n).toBe(3);
    m.unmount();
  });

  test('a covered post does not step either', () => {
    mount(deckOf().deck, { covered: true });
    see(true);
    flush(16);
    expect(steps.n).toBe(0);
  });

  test('the loop is cancelled when the post goes', () => {
    const m = mount(deckOf().deck);
    see(true);
    expect(queue.size).toBe(1);
    m.unmount();
    expect(queue.size).toBe(0);
  });

  test("a head is moved by transform alone: a frame writes no left, top or font size", () => {
    mount(deckOf().deck);
    see(true);
    const before = heads().map((b) => [b.style.left, b.style.top, b.style.fontSize]);
    flush(16); flush(32);
    expect(heads().map((b) => [b.style.left, b.style.top, b.style.fontSize])).toEqual(before);
    expect(heads()[0]!.style.transform).toMatch(/translate/);
  });
});

/* A host whose chips and cover the test changes, so a reorder, a vanished kind and a cover are each a rerender of the same effect. */
function mountLive(first: readonly Chip[]) {
  const press = vi.fn((_kind: string) => 'held' as const);
  let setChips: (c: readonly Chip[]) => void = () => {};
  let setCovered: (c: boolean) => void = () => {};
  const views: (CardView | null)[] = [];
  function Host() {
    const [chips, c] = useState(first);
    const [covered, k] = useState(false);
    setChips = c; setCovered = k;
    const deck = useMemo(() => ({ ...deckOf({ chips }).deck, press }), [chips]);
    return <HeadsWillRollEffect {...propsOf(deck, views, false, covered)} />;
  }
  const world = renderInWorld(<Host />);
  return { ...world, press, chips: (c: readonly Chip[]) => act(() => setChips(c)), cover: (c: boolean) => act(() => setCovered(c)) };
}
const reelFirst = () => act(() => { fireEvent.keyDown(heads()[0]!, { key: 'Enter' }); });

describe('Heads Will Roll: the render order', () => {
  test("a mixed deck (an Overreaction kind and the React head) is drawn in the order the orbit projects", () => {
    const chips = [chip('a', 'A', 3), chip('b', 'B', 2, { local: true }), chip('c', 'C', 7), chip('d', 'D', 4, { local: true }), chip('e', 'E', 1)];
    mount(deckOf({ chips }).deck);
    const projected = steps.orbit!.bodies().map((b) => b.id);
    expect(heads().map((b) => b.getAttribute('data-head'))).toEqual(projected);
    expect(projected.at(-1)).toBe('react');
  });
});

describe('Heads Will Roll: what lets a reel go, and where focus stays', () => {
  test('unmounting clears the reel timer', () => {
    const m = mountLive(CHIPS);
    reelFirst();
    m.unmount();
    act(() => { vi.advanceTimersByTime(10_000); });
    expect(m.press).not.toHaveBeenCalled();
  });

  test("a reel on a kind that left the post is let go", () => {
    const m = mountLive(CHIPS);
    reelFirst();
    m.chips(CHIPS.filter((c) => c.key !== 'fire'));
    act(() => { vi.advanceTimersByTime(10_000); });
    expect(m.press).not.toHaveBeenCalled();
    expect(document.querySelector('.dw-hwr-reel')).toBeNull();
  });

  test('a cover over the post lets a reel go, and going off screen does not', () => {
    const m = mountLive(CHIPS);
    see(true);
    reelFirst();
    see(false);
    expect(document.querySelector('.dw-hwr-reel')).not.toBeNull();
    m.cover(true);
    expect(document.querySelector('.dw-hwr-reel')).toBeNull();
    act(() => { vi.advanceTimersByTime(10_000); });
    expect(m.press).not.toHaveBeenCalled();
  });

  test('a head that has focus keeps it when a change of counts reorders the heads', () => {
    /* A browser drops focus from a node that is moved; jsdom keeps it, so the move is made to drop it here. */
    const insert = Node.prototype.insertBefore;
    let blurred = 0;
    vi.spyOn(Node.prototype, 'insertBefore').mockImplementation(function <T extends Node>(this: Node, node: T, ref: Node | null): T {
      if (node instanceof HTMLElement && node === document.activeElement) { blurred++; node.blur(); }
      return insert.call(this, node, ref) as T;
    });
    const m = mountLive(CHIPS);
    const fire = heads().find((b) => b.getAttribute('data-head') === 'k:fire')!;
    act(() => { fire.focus(); });
    expect(document.activeElement).toBe(fire);
    /* tea overtakes fire: the heads' order changes, and fire's node is the one that moves. */
    m.chips([chip('tea', 'T', 9), chip('wow', 'W', 2, { local: true }), chip('fire', 'F', 6)]);
    const order = heads().map((b) => b.getAttribute('data-head'));
    expect(order[0]).toBe('k:tea');
    expect(blurred, 'the reorder moved the focused head').toBeGreaterThan(0);
    expect(document.activeElement).toBe(heads().find((b) => b.getAttribute('data-head') === 'k:fire'));
  });

  test("the orbit is given the heads and settings by an effect, not by every render", () => {
    const m = mountLive(CHIPS);
    const before = [steps.setHeads, steps.setSettings];
    m.cover(true);
    m.cover(false);
    expect([steps.setHeads, steps.setSettings]).toEqual(before);
  });

  test('a press during a step reads the step\'s projection, and sorts nothing again', () => {
    mount(deckOf().deck);
    see(true);
    flush(16); flush(32);
    const n = steps.project;
    act(() => { fireEvent.keyDown(heads()[0]!, { key: 'Enter' }); });
    expect(steps.project).toBe(n);
  });

  test("the reel bar is inside the head's foot, never under it where the box's border would clip it", () => {
    const here = path.dirname(fileURLToPath(import.meta.url));
    const css = fs.readFileSync(path.join(here, 'heads-will-roll.css'), 'utf8');
    const rule = css.match(/\.dw-hwr-reel \{[^}]*\}/)![0];
    expect(rule).toMatch(/bottom:\s*\d+%/);
    expect(rule).not.toMatch(/top:\s*calc\(100%/);
  });
});

describe('Heads Will Roll: where it fills', () => {
  const rectOf = (w: number, h: number, left = 0, top = 0) => ({ x: left, y: top, left, top, right: left + w, bottom: top + h, width: w, height: h, toJSON: () => ({}) });
  const OUTER = { w: 900, h: 700 }, AREA = { w: 600, h: 300 };
  const places = (cls: string) => {
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      if (this.classList.contains('kb-act-main')) return rectOf(OUTER.w, OUTER.h);
      if (this.classList.contains('kb-origin-area')) return rectOf(AREA.w, AREA.h, 10, 40);
      return rectOf(300, 120, 20, 60);
    });
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(function (this: HTMLElement) { return this.classList.contains('kb-act-main') ? OUTER.w : this.classList.contains('kb-origin-area') ? AREA.w : 0; });
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(function (this: HTMLElement) { return this.classList.contains('kb-act-main') ? OUTER.h : this.classList.contains('kb-origin-area') ? AREA.h : 0; });
    return cls;
  };
  const boxes = () => ['.dw-hwr-ground', '.dw-hwr-heads'].map((q) => { const el = document.querySelector<HTMLElement>(q)!; return [el.style.left, el.style.top, el.style.width, el.style.height]; });

  test("in a thread the ground and the heads' layer are the post body's box, border to border", () => {
    places('kb-act-main');
    renderInWorld(<div className="kb-act-main" data-kb-content-area><HeadsWillRollEffect {...propsOf(deckOf().deck, [])} /></div>);
    /* Both lie in band slots that fill the area's padding box: each one's own corner is the area's, at the area's size. */
    expect(boxes()).toEqual([['0px', '0px', '900px', '700px'], ['0px', '0px', '900px', '700px']]);
    expect(document.querySelector('[data-kb-hwr]')!.hasAttribute('data-kb-bleed')).toBe(true);
  });

  test('the sky is in the ground band and the heads in the reach band of the content area (over a spun thread\'s ORIGIN box: #1911), and the post makes no other', () => {
    places('kb-act-main');
    renderInWorld(<div className="kb-act-main" data-kb-content-area><HeadsWillRollEffect {...propsOf(deckOf().deck, [])} /></div>);
    const area = document.querySelector('.kb-act-main')!;
    expect(area.querySelector(':scope > [data-kb-band="ground"] .dw-hwr-ground')).not.toBeNull();
    const reach = area.querySelector(':scope > [data-kb-band="reach"]')!;
    expect(reach, 'a reach layer').not.toBeNull();
    expect(reach.querySelector('.dw-hwr-heads')).not.toBeNull();
    expect(reach.querySelectorAll('button.dw-hwr-head')).toHaveLength(heads().length);
    expect(area.querySelectorAll('[data-kb-band]')).toHaveLength(2);
    expect(document.querySelector('[data-kb-hwr]')!.querySelector('.dw-hwr-ground, .dw-hwr-heads'), 'nothing of either is left in the host').toBeNull();
  });

  test('the sky is lowest in the ground band whatever the play order, so another card\'s ground (Feelin\' Fab\'s foil) is over it (#2204)', () => {
    places('kb-act-main');
    renderInWorld(<div className="kb-act-main" data-kb-content-area><HeadsWillRollEffect {...propsOf(deckOf().deck, [])} /></div>);
    const earlier = bandSlot(document.querySelector<HTMLElement>('.kb-act-main')!, 'ground', { play: 'foil', at: '2000-01-01T00:00:00Z' });
    const sky = document.querySelector('.dw-hwr-ground')!.closest('[data-kb-band-slot]')!;
    expect([...earlier.parentElement!.children]).toEqual([sky, earlier]);
  });

  test('a head takes presses itself: the layer and the slots around it take none, so a head is the pressed element at its own place', () => {
    places('kb-act-main');
    renderInWorld(<div className="kb-act-main" data-kb-content-area><HeadsWillRollEffect {...propsOf(deckOf().deck, [])} /></div>);
    const css = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), 'heads-will-roll.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//gu, '');
    expect(css.match(/\.dw-hwr-heads(?:\.dw-hwr-heads)*\s*\{[^}]*\}/u)![0]).toMatch(/pointer-events:\s*none/u);
    expect(css.match(/\.dw-hwr-head\s*\{[^}]*\}/u)![0]).toMatch(/pointer-events:\s*auto/u);
    /* The slot is the engine's, and takes none. */
    expect((document.querySelector('[data-kb-band="reach"] [data-kb-band-slot]') as HTMLElement).style.pointerEvents).toBe('none');
  });

  test('the heads come after the post\'s words in the document, so Tab reaches the words first', () => {
    places('kb-act-main');
    renderInWorld(<div className="kb-act-main" data-kb-content-area><HeadsWillRollEffect {...propsOf(deckOf().deck, [])}><a href="#x">a link</a></HeadsWillRollEffect></div>);
    const link = document.querySelector('.dw-hwr-words a')!;
    expect(link.compareDocumentPosition(heads()[0]!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  /* The heads are the post's reactions, drawn over any ink as the reactions row is: a press on one is the head's, and a card scrubbed on the post (Whoops!, Graffiti) starts nothing under it. */
  test("the heads are lifted over a post's ink, as the reactions row is", () => {
    places('kb-act-main');
    renderInWorld(<div className="kb-act-main" data-kb-content-area><HeadsWillRollEffect {...propsOf(deckOf().deck, [])} /></div>);
    const body = document.querySelector('.kb-act-main')!;
    for (const head of heads()) expect(liftedOver(head.firstElementChild, body), head.getAttribute('aria-label')!).toBe(true);
    expect(liftedOver(document.querySelector('.dw-hwr-words p'), body), 'the words are not lifted').toBe(false);
  });

  test("in the ORIGIN box they are the box's area, not the opening post's body around it", () => {
    places('kb-origin-area');
    renderInWorld(<div className="kb-act-main" data-kb-content-area><div className="kb-origin-area" data-kb-content-area><HeadsWillRollEffect {...propsOf(deckOf().deck, [])} place="origin" /></div></div>);
    expect(boxes()).toEqual([['0px', '0px', '600px', '300px'], ['0px', '0px', '600px', '300px']]);
    const origin = document.querySelector('.kb-origin-area')!;
    for (const q of ['.dw-hwr-ground', '.dw-hwr-heads']) expect(document.querySelector(q)!.closest('[data-kb-band]')!.parentElement, q).toBe(origin);
  });
});

/* Under Console Slog (`redrawn`) the starfield is the terminal's sparkle; the heads are drawn as ever. */
describe('Heads Will Roll under a redrawn post', () => {
  const seen: GroundNow[] = [];
  const Probe = () => { seen.push(useGround()); return <p>Hello.</p>; };
  const mountRedrawn = (redrawn: boolean) => renderInWorld(<HeadsWillRollEffect {...propsOf(deckOf().deck, [])} {...(redrawn ? { redrawn: true as const } : {})} >{<Probe />}</HeadsWillRollEffect>);
  beforeEach(() => { seen.length = 0; });

  test('it draws no starfield, gives a still sparkle of dots, and still draws its heads', () => {
    mountRedrawn(true);
    expect(document.querySelector('.dw-hwr-ground')).toBeNull();
    expect(seen.at(-1)!.inks).toBeUndefined();
    expect(seen.at(-1)!.sparkles).toHaveLength(1);
    expect(seen.at(-1)!.sparkles[0]).toMatchObject({ glyphs: '.', density: 0.015, still: true });
    expect(Number.isInteger(seen.at(-1)!.sparkles[0]!.seed)).toBe(true);
    expect(heads()).toHaveLength(4);
  });

  test('the sparkle is seeded from the post alone, the same on every render', () => {
    mountRedrawn(true);
    const seed = seen.at(-1)!.sparkles[0]!.seed;
    cleanup(); seen.length = 0;
    mountRedrawn(true);
    expect(seen.at(-1)!.sparkles[0]!.seed).toBe(seed);
  });

  test('not redrawn it draws its starfield and gives no ground', () => {
    mountRedrawn(false);
    expect(document.querySelector('.dw-hwr-ground')).not.toBeNull();
    expect(seen.at(-1)!.sparkles).toEqual([]);
  });

  test('a release (redrawn to not redrawn on one mounted post) places the starfield it draws again', () => {
    let release = () => {};
    const Flip = () => {
      const [held, setHeld] = useState(true);
      release = () => setHeld(false);
      return <HeadsWillRollEffect {...propsOf(deckOf().deck, [])} {...(held ? { redrawn: true as const } : {})}><Probe /></HeadsWillRollEffect>;
    };
    renderInWorld(<Flip />);
    expect(document.querySelector('.dw-hwr-ground')).toBeNull();
    act(() => release());
    const ground = document.querySelector('.dw-hwr-ground') as HTMLElement;
    expect(ground).not.toBeNull();
    expect(ground.style.width).toBe('300px');
  });
});

describe('Heads Will Roll: still screens and the sky', () => {
  const reduce = () => document.documentElement.setAttribute('data-kb-motion', 'reduce');
  const downs = () => [...new Set(steps.downs)];
  const tick = (ms: number) => act(() => { vi.advanceTimersByTime(ms); });
  const placeOf = (id: string) => document.querySelector<HTMLElement>(`[data-head="${id}"]`)!.style.transform;

  test('under still the heads are set down once, at the 0th place, and painted', () => {
    mount(deckOf().deck, { still: true });
    see(true);
    expect(downs()).toEqual([0]);
    tick(60_000);
    expect(downs(), 'History\'s still never moves them again').toEqual([0]);
  });

  test('a post that becomes History\'s still after set-downs under reduced motion is frozen in its first set-down', () => {
    reduce();
    const views: (CardView | null)[] = [];
    const { deck } = deckOf();
    let freeze: () => void = () => {};
    function Host() {
      const [still, setStill] = useState(false);
      freeze = () => setStill(true);
      return <HeadsWillRollEffect {...propsOf(deck, views, still, false)} />;
    }
    renderInWorld(<Host />);
    see(true);
    tick(20_001);
    expect(downs()).toEqual([0, 1, 2]);
    steps.downs = [];
    act(() => freeze());
    expect(steps.downs.at(-1), 'History\'s still is the first set-down').toBe(0);
  });

  test('under reduced motion the heads are set down in the 0th place, then in one more every 10 seconds while the post is in view', () => {
    reduce();
    mount(deckOf().deck);
    see(true);
    expect(downs()).toEqual([0]);
    const first = placeOf('k:fire');
    tick(9_999);
    expect(downs()).toEqual([0]);
    tick(2);
    expect(downs()).toEqual([0, 1]);
    expect(placeOf('k:fire'), 'a set-down moves the head, by a cut').not.toBe(first);
    tick(10_000);
    expect(downs()).toEqual([0, 1, 2]);
    expect(queue.size, 'no frame loop under reduced motion').toBe(0);
    expect(steps.n).toBe(0);
  });

  test('the set-downs stop when the post leaves the screen, and go on when it is back', () => {
    reduce();
    mount(deckOf().deck);
    see(true);
    tick(10_000);
    expect(downs()).toEqual([0, 1]);
    see(false);
    tick(60_000);
    expect(downs()).toEqual([0, 1]);
    see(true);
    tick(10_000);
    expect(downs().length).toBe(3);
    expect(downs().at(-1)).toBe(downs().at(-2)! + 1);
  });

  test('the set-downs stop while the post is covered', () => {
    reduce();
    mount(deckOf().deck, { covered: true });
    see(true);
    tick(60_000);
    expect(steps.downs.filter((n) => n > 0)).toEqual([]);
  });

  test('unmounting mid-run clears the set-down timer: nothing lands after the post is gone', () => {
    reduce();
    const idle = vi.getTimerCount();
    const m = mount(deckOf().deck);
    see(true);
    tick(4_000);
    expect(vi.getTimerCount(), 'one timer is waiting').toBe(idle + 1);
    const before = steps.downs.length;
    m.unmount();
    expect(vi.getTimerCount(), 'unmounting cleared it').toBe(idle);
    tick(60_000);
    expect(steps.downs.length, 'no set-down after unmount').toBe(before);
  });

  test('a post that becomes covered mid-run stops being set down, and resumes when uncovered', () => {
    reduce();
    const idle = vi.getTimerCount();
    const m = mountLive(CHIPS);
    see(true);
    tick(10_000);
    expect(downs()).toEqual([0, 1]);
    m.cover(true);
    expect(vi.getTimerCount(), 'the cover cleared the timer').toBe(idle);
    tick(60_000);
    expect(downs(), 'nothing advances under the cover').toEqual([0, 1]);
    m.cover(false);
    expect(vi.getTimerCount()).toBe(idle + 1);
    tick(10_000);
    expect(downs().at(-1), 'it goes on from where it stood').toBe(2);
  });

  test('motion going back to full stops the set-downs and the frame loop resumes', async () => {
    reduce();
    const idle = vi.getTimerCount();
    mount(deckOf().deck);
    see(true);
    tick(10_000);
    expect(downs()).toEqual([0, 1]);
    expect(queue.size, 'no frames while reduced').toBe(0);
    await act(async () => { document.documentElement.removeAttribute('data-kb-motion'); });
    expect(vi.getTimerCount(), 'the set-down timer is gone').toBe(idle);
    tick(60_000);
    expect(downs(), 'no more set-downs').toEqual([0, 1]);
    expect(queue.size, 'the frame loop is running').toBe(1);
    const n = steps.n;
    act(() => flush(16));
    act(() => flush(32));
    expect(steps.n, 'and steps the orbit').toBeGreaterThan(n);
  });

  test('going off and on screen leaves one set-down timer, never two', () => {
    reduce();
    const idle = vi.getTimerCount();
    mount(deckOf().deck);
    see(true);
    expect(vi.getTimerCount()).toBe(idle + 1);
    see(false);
    expect(vi.getTimerCount(), 'none while off screen').toBe(idle);
    see(true);
    expect(vi.getTimerCount()).toBe(idle + 1);
    see(true);
    expect(vi.getTimerCount(), 'a repeat sighting adds none').toBe(idle + 1);
    tick(10_000);
    expect(vi.getTimerCount(), 'a landed set-down re-arms exactly one').toBe(idle + 1);
  });

  test('a reel running when a set-down lands keeps running, and the reaction lands', () => {
    reduce();
    const { deck, press } = deckOf();
    mount(deck);
    see(true);
    tick(9_500);
    act(() => { fireEvent.keyDown(heads()[0]!, { key: 'Enter' }); });
    const bar = document.querySelector('.dw-hwr-reel');
    expect(bar).not.toBeNull();
    tick(600);
    expect(downs(), 'the set-down landed at 10 seconds, inside the reel').toEqual([0, 1]);
    expect(document.querySelector('.dw-hwr-reel'), 'the same bar is still running').toBe(bar);
    expect(press).not.toHaveBeenCalled();
    tick(5_000);
    expect(press).toHaveBeenCalledWith('fire');
  });

  test('a set-down moves no focus and announces nothing', () => {
    reduce();
    mount(deckOf().deck);
    see(true);
    act(() => { heads()[1]!.focus(); });
    const note = document.querySelector('.dw-hwr-note')!;
    tick(10_000);
    expect(document.activeElement).toBe(heads()[1]);
    expect(note.textContent).toBe('');
  });

  test('the ground draws the sky: a starfield child whose slide plays only while the heads move, in view and uncovered, with no mark in the markup', () => {
    /* The slide is the stars' CSS animation, paused in the stylesheet; the effect plays and pauses it through the element's animations, so the post's
       markup is the same live and still (the moment contract, instances/divided-world/ui/moment.test.tsx). jsdom has no animations: a fake stands in. */
    const state = { playing: false, calls: 0 };
    const slide = { play: () => { state.playing = true; state.calls++; }, pause: () => { state.playing = false; state.calls++; } };
    const proto = HTMLElement.prototype as unknown as { getAnimations?: () => unknown[] };
    const before = proto.getAnimations;
    proto.getAnimations = function (this: HTMLElement) { return this.classList.contains('dw-hwr-stars') ? [slide] : []; };
    try {
      const m = mount(deckOf().deck);
      const ground = () => document.querySelector<HTMLElement>('.dw-hwr-ground')!;
      expect(ground().querySelector('.dw-hwr-stars')).not.toBeNull();
      expect(state.playing, 'off screen').toBe(false);
      see(true);
      expect(state.playing, 'in view').toBe(true);
      expect(ground().outerHTML, 'nothing in the markup says it drifts').not.toMatch(/drift/u);
      see(false);
      expect(state.playing, 'off screen again').toBe(false);
      m.unmount();
      cleanup();
      reduce();
      mount(deckOf().deck);
      see(true);
      expect(state.playing, 'calm').toBe(false);
      cleanup();
      document.documentElement.removeAttribute('data-kb-motion');
      mount(deckOf().deck, { covered: true });
      see(true);
      expect(state.playing, 'covered').toBe(false);
      expect(state.calls).toBeGreaterThan(0);
    } finally {
      if (before) proto.getAnimations = before; else delete proto.getAnimations;
    }
  });

  test('the Lens says what reduced motion does to the heads', () => {
    const m = mount(deckOf().deck);
    expect(lastView(m).report).toContain('With reduced motion the heads do not glide: they are set down in new places every 10 seconds, and every press reels in.');
    expect(lastView(m).report).not.toContain('stand still');
  });

  test('the stylesheet draws space.webp and stars.webp, no dot gradients, and no blend', () => {
    const css = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), 'heads-will-roll.css'), 'utf8');
    expect(css).toContain('art/space.webp');
    expect(css).toContain('art/stars.webp');
    expect(css).not.toContain('radial-gradient(1px');
    expect(css).not.toMatch(/mix-blend-mode/);
    const ground = css.match(/\.dw-hwr-ground\s*\{[^}]*\}/)![0];
    expect(ground, 'the ground is a size container, so the stars are measured in its height').toContain('container-type: size');
    const stars = css.match(/\.dw-hwr-stars\s*\{[^}]*\}/)![0];
    const wider = Number(/width:\s*calc\(100%\s*\+\s*([\d.]+)cqh\)/.exec(stars)?.[1]);
    const slide = Number(/@keyframes dw-hwr-drift\s*\{[^@]*?to\s*\{\s*transform:\s*translateX\(-([\d.]+)cqh\)/.exec(css)?.[1]);
    expect(wider, 'the stars are wider than the ground by a cqh term').toBeGreaterThan(0);
    expect(slide, 'and slide by exactly that much, so the loop is seamless').toBe(wider);
  });
});

/* The room: the heads step, and the stars drift, only while the content area has area (docs/plans/2026-12-17-sweep-settle-plan.md, Task 1). The box is the one `getBoundingClientRect` is told and a fake
   ResizeObserver reports when the test changes it. */
describe('Heads Will Roll: the room (a box with area)', () => {
  let area = { w: 300, h: 200 };
  let resizes: (() => void)[] = [];
  class FakeResize { constructor(cb: () => void) { resizes.push(cb); } observe() {} unobserve() {} disconnect() {} }
  const resizeTo = (w: number, h: number) => { area = { w, h }; act(() => { for (const cb of [...resizes]) cb(); }); };
  beforeEach(() => {
    area = { w: 300, h: 200 }; resizes = [];
    vi.stubGlobal('ResizeObserver', FakeResize);
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(() => ({ x: 0, y: 0, left: 0, top: 0, right: area.w, bottom: area.h, width: area.w, height: area.h, toJSON: () => ({}) }));
  });

  test('the gate: a box with no area requests no frame, and one that loses area cancels the pending frame and gains it back', () => {
    area = { w: 0, h: 0 };
    mount(deckOf().deck);
    see(true);
    expect(queue.size, 'no area, no frame').toBe(0);
    resizeTo(300, 200);
    expect(queue.size, 'area gained').toBe(1);
    flush(16); flush(32);
    expect(steps.n).toBe(2);
    resizeTo(300, 0);
    expect(queue.size, 'a box with no height has no room').toBe(0);
    flush(48);
    expect(steps.n).toBe(2);
    resizeTo(0, 200);
    expect(queue.size, 'a box with no width has no room').toBe(0);
  });

  test('the stars drift only while there is room', () => {
    const state = { playing: false };
    const slide = { play: () => { state.playing = true; }, pause: () => { state.playing = false; } };
    const proto = HTMLElement.prototype as unknown as { getAnimations?: () => unknown[] };
    const before = proto.getAnimations;
    proto.getAnimations = function (this: HTMLElement) { return this.classList.contains('dw-hwr-stars') ? [slide] : []; };
    try {
      area = { w: 0, h: 0 };
      mount(deckOf().deck);
      see(true);
      expect(state.playing, 'in view, no area').toBe(false);
      resizeTo(300, 200);
      expect(state.playing, 'area gained').toBe(true);
      resizeTo(0, 0);
      expect(state.playing, 'area lost').toBe(false);
    } finally {
      if (before) proto.getAnimations = before; else delete proto.getAnimations;
    }
  });

  test('a reel started on a head still runs to its end and lands after the frames stop for want of area', () => {
    const { deck, press } = deckOf();
    mount(deck);
    see(true);
    flush(16);
    reelFirst();
    expect(document.querySelector('.dw-hwr-reel')).not.toBeNull();
    resizeTo(0, 0);
    expect(queue.size, 'the frames have stopped').toBe(0);
    expect(document.querySelector('.dw-hwr-reel'), 'the reel runs on').not.toBeNull();
    act(() => { vi.advanceTimersByTime(20_000); });
    expect(press).toHaveBeenCalledTimes(1);
    expect(press).toHaveBeenCalledWith('fire');
    expect(document.querySelector('.dw-hwr-reel')).toBeNull();
  });
});
